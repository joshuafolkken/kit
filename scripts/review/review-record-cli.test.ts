import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { observation_ledger } from '#scripts/observations/observation-ledger'
import { observation_ledger_home } from '#scripts/observations/observation-ledger-home'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { review_finding_ledger } from './review-finding-ledger'
import { review_record_cli } from './review-record-cli'
import type { review_record_interaction } from './review-record-interaction'
import { review_record_store } from './review-record-store'
import { review_record_store_fixture } from './review-record-store-fixture'

vi.mock('#scripts/observations/observation-ledger-home', async (original) => {
	const actual = await original<{ observation_ledger_home: typeof observation_ledger_home }>()

	return { observation_ledger_home: { ...actual.observation_ledger_home, ledger_root: vi.fn() } }
})

const reviewed_record_mock = vi.hoisted(() => vi.fn())

// The real record would retake this checkout's reviewed-tree stamp, which a running lane reads.
vi.mock('./review-reviewed-tree', () => ({
	review_reviewed_tree: { record: reviewed_record_mock },
}))

// The reuse answer reads this checkout's tree and the issue; `review-record-cli-reuse.test.ts` owns it.
vi.mock('./review-round-reuse', () => ({
	review_round_reuse: {
		REUSE: { AGAIN: 'again', DELTA: 'delta', HELD: 'held', WHOLE: 'whole' },
		answer_here: vi.fn().mockResolvedValue({ reuse: 'again' }),
	},
}))

const report_due_mock = vi.hoisted(() => vi.fn())

// The due answer reads this checkout's change; `review-record-interaction.test.ts` owns it.
vi.mock('./review-record-interaction', async (original) => {
	const actual = await original<{
		review_record_interaction: typeof review_record_interaction
	}>()

	return {
		review_record_interaction: {
			...actual.review_record_interaction,
			report_due: report_due_mock,
		},
	}
})

const restart_mock = vi.hoisted(() => vi.fn())

// The restart reads this checkout's launch; `review-record-pinned.test.ts` owns it.
vi.mock('./review-record-pinned', () => ({
	review_record_pinned: { restart_if_moved: restart_mock },
}))

const make_directory = temporary_directory('suite')
const TEST_DIR = make_directory('review-record-')
const NOW = new Date('2026-09-22T00:00:00Z')
const INTERACTION = '--interaction'

afterEach(() => {
	vi.restoreAllMocks()
})

// A checkout keeping the ledger, with the store under it.
function root_of(name: string): string {
	return review_record_store_fixture.kept_root(path.join(TEST_DIR, name))
}

function issue_file(issue: number): string {
	return review_record_store.file_path(issue)
}

function recorded_root(name: string): string {
	const line = '- rf:none | none | - | 2026-09-22 | #2343\n'

	return review_record_store_fixture.recorded_root(path.join(TEST_DIR, name), 2343, line)
}

async function quietly(run: () => Promise<number>): Promise<number> {
	const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
	const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
	const code = await run()

	info.mockRestore()
	error.mockRestore()

	return code
}

describe('review_record_cli.build_lines', () => {
	it('writes a zero-finding line when no findings are given', () => {
		const lines = review_record_cli.build_lines({ issue: 5, findings: [] }, '2026-09-22')

		expect(lines).toEqual(['- rf:none | none | - | 2026-09-22 | #5'])
	})
})

describe('review_record_cli.run', () => {
	it('appends a round boundary and one finding line per finding to the issue file', async () => {
		const root = root_of('with-findings')
		const argv = ['--issue', '2325', 'tests:medium:a.ts', 'security:low:b.ts']
		const code = await quietly(async () => await review_record_cli.run(argv, NOW, root))

		expect(code).toBe(0)
		expect(readFileSync(issue_file(2325), 'utf8')).toBe(
			'- rb:2026-09-22 | #2325\n- rf:tests | medium | a.ts | 2026-09-22 | #2325\n- rf:security | low | b.ts | 2026-09-22 | #2325\n',
		)
	})

	it('records a zero-finding round as one line after its boundary', async () => {
		const root = root_of('zero-round')

		await quietly(async () => await review_record_cli.run(['--issue', '2325'], NOW, root))

		expect(readFileSync(issue_file(2325), 'utf8')).toBe(
			'- rb:2026-09-22 | #2325\n- rf:none | none | - | 2026-09-22 | #2325\n',
		)
	})

	it('refuses without a valid issue number and writes nothing', async () => {
		const root = root_of('none')
		const code = await quietly(
			async () => await review_record_cli.run(['tests:low:a.ts'], NOW, root),
		)

		expect(code).toBe(1)
		expect(await review_record_store.read()).toBe('')
	})
})

// joshuafolkken/kit#3422: a refused spec printed only the usage line, so the reader grepped for the
// category and severity vocabulary. The refusal now names it, built from the ledger's constants.
async function refusal_of(argv: ReadonlyArray<string>): Promise<string> {
	const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

	await review_record_cli.run(argv, NOW, root_of('refused'))
	const printed = error.mock.calls.flat().join('\n')

	error.mockRestore()

	return printed
}

describe('review_record_cli.run — a refused spec names the accepted values', () => {
	it.each(review_finding_ledger.CATEGORIES)('names the category %s', async (category) => {
		expect(await refusal_of(['--issue', '3422', 'bug:low:package.json'])).toContain(category)
	})

	it.each(review_finding_ledger.SEVERITIES)('names the severity %s', async (severity) => {
		expect(await refusal_of(['--issue', '3422', 'bug-risks:minor:a.ts'])).toContain(severity)
	})

	it('names the accepted values on an unknown flag too', async () => {
		expect(await refusal_of(['--bogus'])).toBe(review_record_cli.usage_text())
	})

	it('builds the accepted-values line from the list it is given', () => {
		expect(review_record_cli.accepted_values('<x>', ['one', 'two'])).toBe('  <x>: one | two')
	})

	it('keeps the --check usage short', async () => {
		const printed = await refusal_of(['--check'])

		expect(printed).not.toContain(review_finding_ledger.CATEGORIES[0])
	})
})

// joshuafolkken/kit#2919 regression: two lanes recording at once wrote one file's tail, so their pull
// requests conflicted on the ledger. Each issue now writes its own file, and the two never meet.
describe('review_record_cli.run — two parallel lanes', () => {
	it('writes each issue to its own file, and the check finds both', async () => {
		const root = root_of('parallel')

		await quietly(async () => await review_record_cli.run(['--issue', '101'], NOW, root))
		await quietly(async () => await review_record_cli.run(['--issue', '102'], NOW, root))

		expect(readFileSync(issue_file(101), 'utf8')).not.toContain('#102')
		expect(readFileSync(issue_file(102), 'utf8')).not.toContain('#101')
		expect(
			await quietly(
				async () => await review_record_cli.run(['--check', '--issue', '101'], NOW, root),
			),
		).toBe(0)
		expect(
			await quietly(
				async () => await review_record_cli.run(['--check', '--issue', '102'], NOW, root),
			),
		).toBe(0)
	})
})

describe('review_record_cli.run --check', () => {
	it('exits 0 when the round is recorded', async () => {
		const root = recorded_root('check-ok')

		expect(
			await quietly(
				async () => await review_record_cli.run(['--check', '--issue', '2343'], NOW, root),
			),
		).toBe(0)
	})

	it('exits 0 when no ledger is kept (not-required)', async () => {
		const root = path.join(TEST_DIR, 'check-absent')

		expect(
			await quietly(
				async () => await review_record_cli.run(['--check', '--issue', '2343'], NOW, root),
			),
		).toBe(0)
	})

	it('exits 1 when the round is not recorded', async () => {
		const root = recorded_root('check-missing')

		expect(
			await quietly(
				async () => await review_record_cli.run(['--check', '--issue', '9999'], NOW, root),
			),
		).toBe(1)
	})
})

// joshuafolkken/kit#9509: a round goes to the store, never the tree, so recording it after the push
// leaves no file for `pnpm josh followup` to push onto the open pull request.
describe('review_record_cli.run — the tree', () => {
	it('writes nothing into the checkout it records for', async () => {
		const root = root_of('tree-untouched')
		const ledger_file = path.join(root, observation_ledger.ledger_file(9509))

		await quietly(async () => await review_record_cli.run(['--issue', '9509'], NOW, root))

		expect(existsSync(ledger_file)).toBe(false)
		expect(existsSync(issue_file(9509))).toBe(true)
	})
})

// joshuafolkken/kit#2919: both halves default to the work tree the command runs in, so a lane's
// `not-required` answer is its own checkout's.
describe('review_record_cli.run — default ledger', () => {
	it('records and checks against the running work tree', async () => {
		const root = root_of('lane')

		vi.mocked(observation_ledger_home.ledger_root).mockReturnValue(root)
		await quietly(async () => await review_record_cli.run(['--issue', '2419'], NOW))
		const code = await quietly(
			async () => await review_record_cli.run(['--check', '--issue', '2419'], NOW),
		)

		expect(readFileSync(issue_file(2419), 'utf8')).toBe(
			'- rb:2026-09-22 | #2419\n- rf:none | none | - | 2026-09-22 | #2419\n',
		)
		expect(code).toBe(0)
	})
})

describe('review_record_cli.run — the reviewed tree', () => {
	// joshuafolkken/kit#4620: the ship reuses a code round while the tree it recorded holds still.
	it('records the reviewed tree for a code round, and not for an interaction round', async () => {
		const root = root_of('reviewed-tree')

		reviewed_record_mock.mockClear()
		await quietly(async () => await review_record_cli.run(['--issue', '4620'], NOW, root))
		await quietly(
			async () => await review_record_cli.run(['--issue', '4620', INTERACTION], NOW, root),
		)

		expect(reviewed_record_mock).toHaveBeenCalledOnce()
	})

	// joshuafolkken/kit#4620: a High is never fixed in place, so the reviewed tree never vouches for it.
	it('leaves the files a High cites out of the reviewed tree', async () => {
		const root = root_of('reviewed-tree-high')

		reviewed_record_mock.mockClear()
		await quietly(
			async () =>
				await review_record_cli.run(
					['--issue', '4620', 'bug-risks:high:a.ts:12', 'bug-risks:medium:b.ts'],
					NOW,
					root,
				),
		)

		expect(reviewed_record_mock).toHaveBeenCalledExactlyOnceWith(['a.ts:12'])
	})
})

// joshuafolkken/kit#4835: a round-1 fix can make the interaction review due after its brief opened.
describe('review_record_cli.run — what the round made due', () => {
	it('asks after a recorded code round, and not after an interaction round', async () => {
		const root = root_of('interaction-due')

		report_due_mock.mockClear()
		restart_mock.mockClear()
		await quietly(async () => await review_record_cli.run(['--issue', '4835'], NOW, root))
		await quietly(
			async () => await review_record_cli.run(['--issue', '4835', INTERACTION], NOW, root),
		)

		expect(report_due_mock).toHaveBeenCalledExactlyOnceWith(4835, root)
		// joshuafolkken/kit#8271: no recorded round starts test:pinned (`review-record-code-round.test.ts`).
		expect(restart_mock).not.toHaveBeenCalled()
	})
})
