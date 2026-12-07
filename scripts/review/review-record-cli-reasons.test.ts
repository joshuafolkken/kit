import { existsSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { run_ship_review } from '#scripts/run/ship/run-ship-review'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { review_prior_findings } from './review-prior-findings'
import { review_record_cli } from './review-record-cli'
import { review_record_store } from './review-record-store'
import { review_record_store_fixture } from './review-record-store-fixture'
import type { review_stop_log } from './review-stop-log'

// joshuafolkken/kit#4817: a finding an agent records with its reason reaches the lane's next stop fix
// and next review prompt, through the stop log `review-prior-findings.ts` reads.

// A test run's stop log writes nothing without a path, so the record is pointed at this one.
const log_target = vi.hoisted(() => ({ path: '' }))

vi.mock('./review-stop-log', async (original) => {
	const actual = await original<{ review_stop_log: typeof review_stop_log }>()

	return {
		review_stop_log: {
			...actual.review_stop_log,
			record: (stop: Parameters<typeof actual.review_stop_log.record>[0]) => {
				actual.review_stop_log.record(stop, log_target.path)
			},
		},
	}
})

const make_directory = temporary_directory('suite')
const TEST_DIR = make_directory('review-record-reasons-')
const LOG = path.join(TEST_DIR, 'review-stops.jsonl')

log_target.path = LOG

// Each record points the store at its own checkout; the spy goes with the test.
afterEach(() => {
	vi.restoreAllMocks()
})

// The real record would retake this checkout's reviewed-tree stamp, which a running lane reads.
vi.mock('./review-reviewed-tree', () => ({ review_reviewed_tree: { record: vi.fn() } }))

vi.mock('./review-round-reuse', () => ({
	review_round_reuse: {
		is_reusable: vi.fn().mockResolvedValue(false),
		is_stale_here: vi.fn().mockResolvedValue(false),
	},
}))

const NOW = new Date('2026-10-25T00:00:00Z')
const ISSUE = 4772
const EPERM_SPEC = 'bug-risks:medium:tick.ts:187'
const EPERM_REASON = 'is_live_pid reads EPERM as dead. A second sentence is not kept.'
const EPERM_ENTRY =
	'tick.ts:187 — is_live_pid reads EPERM as dead. (bug-risks:medium, fixed in place in the review:record stage)'

async function quietly(run: () => Promise<number>): Promise<number> {
	const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
	const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
	const code = await run()

	info.mockRestore()
	error.mockRestore()

	return code
}

function ledger_of(): string {
	return readFileSync(review_record_store.file_path(ISSUE), 'utf8')
}

async function record(name: string, positionals: ReadonlyArray<string>): Promise<string> {
	const root = review_record_store_fixture.kept_root(path.join(TEST_DIR, name))
	const argv = ['--issue', String(ISSUE), ...positionals]
	const code = await quietly(async () => await review_record_cli.run(argv, NOW, root))

	expect(code).toBe(0)

	return root
}

describe('review_record_cli.run with a reason', () => {
	it.each(['passing', 'blocking'])(
		'saves a ship %s finding description (ac-e202c7b5)',
		async (route) => {
			rmSync(LOG, { force: true })
			const prefix = route === 'passing' ? run_ship_review.FIXED_PREFIX : ''
			const verdict = run_ship_review.read_verdict(`${prefix}${EPERM_SPEC} — ${EPERM_REASON}`)

			expect(verdict.kind).not.toBe(run_ship_review.VERDICT.INVALID)
			if (verdict.kind === run_ship_review.VERDICT.INVALID) return

			const outcome = run_ship_review.round_one_outcome(verdict)
			const specs = run_ship_review.recorded_specs(verdict, outcome)

			await record(`ship-${route}`, specs)
			expect(readFileSync(LOG, 'utf8')).toContain('is_live_pid reads EPERM as dead.')
		},
	)

	it('carries the location and reason into the next stop fix and the next review prompt', async () => {
		await record('with-reason', [`${EPERM_SPEC} — ${EPERM_REASON}`])

		const current = [{ kind: 'performance:medium', location: 'tick.ts:190', sentence: 'slow.' }]
		const fix = review_prior_findings.fix_lines(
			review_prior_findings.on_files(String(ISSUE), current, LOG),
		)

		expect(fix).toContain(`- ${EPERM_ENTRY}`)
		expect(review_prior_findings.prompt_clauses(String(ISSUE), LOG)[0]).toContain(EPERM_ENTRY)
	})

	it('keeps the ledger line to the spec alone, as a finding without a reason writes it', async () => {
		await record('ledger-spec', [`${EPERM_SPEC} - ${EPERM_REASON}`])

		expect(ledger_of()).toBe(
			'- rb:2026-10-25 | #4772\n- rf:bug-risks | medium | tick.ts:187 | 2026-10-25 | #4772\n',
		)
	})
})

describe('review_record_cli.run without a reason', () => {
	it('writes the same ledger line as before and nothing to the stop log', async () => {
		rmSync(LOG, { force: true })

		await record('no-reason', [EPERM_SPEC, 'tests:low:a.test.ts'])

		expect(ledger_of()).toBe(
			'- rb:2026-10-25 | #4772\n- rf:bug-risks | medium | tick.ts:187 | 2026-10-25 | #4772\n- rf:tests | low | a.test.ts | 2026-10-25 | #4772\n',
		)
		expect(existsSync(LOG)).toBe(false)
	})
})
