import { derive_check } from '#scripts/document/derive-check'
import { check_reuse } from '#scripts/gate/check-reuse'
import { metrics_totals } from '#scripts/gate/metrics-totals'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { lane_ledger } from '#scripts/lane/lane-ledger'
import { lane_ledger_write } from '#scripts/lane/lane-ledger-write'
import { review_brief_cli } from '#scripts/review/review-brief-cli'
import { run_ship_pre_detach } from '#scripts/run/ship/run-ship-pre-detach'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_chain_background, type Half, type Worker } from './run-chain-background'
import { run_chain_cli } from './run-chain-cli'
import { run_chain_worker_fixture } from './run-chain-worker-fixture'

const josh_run_mock = vi.hoisted(() =>
	vi.fn(async (_argv: ReadonlyArray<string>) => ({ code: 0, out: '' })),
)

vi.mock('#scripts/josh/josh-run', () => ({ josh_command: { josh_run: josh_run_mock } }))

const MAIN_MERGE = 'main:merge'
const SELFCHECK = 'review:selfcheck'
const CHECK_RELATED = 'check:related'
const ACCEPTANCE_CHECK = 'acceptance:check'
const RUN_REVIEW = 'run:review'
const RUN_CUT = 'run:cut'
const ISSUE = '5630'
const FROM = '--from'
const PREFLIGHT_CHECK = 'preflight:check'
// The preflight stage runs beside check:related (joshuafolkken/kit#7773); the acceptance map runs alone
// first (joshuafolkken/kit#9977).
const CHECK_GROUP = [CHECK_RELATED, PREFLIGHT_CHECK]
// The pre-detach pair after the generated-page check (joshuafolkken/kit#9140).
const PAIR = [['exports:unused'], run_ship_pre_detach.guard_test_argv(process.cwd())]
// The test runs in kit, so the chain carries the generated-page check (joshuafolkken/kit#7728).
const AFTER_METRICS = [derive_check.DERIVE_CHECK_ARGV, ...PAIR, [RUN_REVIEW]]
const MAIN_LINE = [
	[MAIN_MERGE],
	[ACCEPTANCE_CHECK],
	[SELFCHECK],
	...CHECK_GROUP.map((name) => [name]),
	...AFTER_METRICS,
]
const REVIEW_NAMES =
	'acceptance:check → review:selfcheck → check:related → preflight:check → metrics-totals → command:derive → exports:unused → guard-tests → run:review'
const STOP_EXIT = 2
const PENDING_EXIT = 4
const UNPINNED_OK = ['--unpinned-ok', 'only logs']
const ACCEPT_METRICS = ['--accept-metrics', 'a new command']
const TITLE = 'Title #5630'
const RESUME_PAST_SELFCHECK = '`pnpm josh run:chain 5630 --from check:related`'
const RESUME_AT_ACCEPTANCE = '`pnpm josh run:chain 5630 --from acceptance:check`'
const { OPENING, JOIN } = run_chain_background.HALF

const info_lines: Array<string> = []
const error_lines: Array<string> = []

function worker(half: Half): Worker {
	return run_chain_background.worker_of(ISSUE, half)
}

// The concurrent pair starts in either order (joshuafolkken/kit#9140): its calls read in stage order.
function is_pair(argv: ReadonlyArray<string>): boolean {
	return PAIR.some(([command]) => command === argv[0])
}

function ran(): ReadonlyArray<ReadonlyArray<string>> {
	const calls = josh_run_mock.mock.calls.map(([argv]) => argv)
	const pair = PAIR.flatMap(([command]) => calls.filter((argv) => argv[0] === command))

	return calls.map((argv) => (is_pair(argv) ? (pair.shift() ?? argv) : argv))
}

function stop_at(...names: ReadonlyArray<string>): void {
	josh_run_mock.mockImplementation(async (argv) => ({
		code: names.includes(argv[0] ?? '') ? STOP_EXIT : 0,
		out: `${String(argv[0])} out`,
	}))
}

// The metrics and scoped-green asks (`run-chain-gates.ts`) answer green unless a test says otherwise;
// no stage reads or writes a green record over the live tree (`run-chain-reuse.ts`).
function stub_live_asks(): void {
	vi.spyOn(metrics_totals, 'totals_check').mockResolvedValue(undefined)
	vi.spyOn(review_brief_cli, 'scoped_refusal').mockResolvedValue(undefined)
	vi.spyOn(lane_child_marker, 'is_child_of').mockReturnValue(false)
	vi.spyOn(check_reuse, 'reusable_checks').mockResolvedValue(new Map())
	vi.spyOn(check_reuse, 'record_green_checks').mockResolvedValue()
}

beforeEach(() => {
	stub_live_asks()
	run_chain_worker_fixture.run_worker_in_place(run_chain_cli.run)
	josh_run_mock.mockReset()
	josh_run_mock.mockResolvedValue({ code: 0, out: '' })
	info_lines.length = 0
	error_lines.length = 0
	vi.spyOn(console, 'info').mockImplementation((line: string) => {
		info_lines.push(line)
	})
	vi.spyOn(console, 'error').mockImplementation((line: string) => {
		error_lines.push(line)
	})
})

afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

describe('run_chain_cli.run — the chain', () => {
	it('runs main:merge, the acceptance map, the self-check, the scoped pair and run:review in order', async () => {
		await expect(run_chain_cli.run([ISSUE])).resolves.toBe(0)

		expect(ran()).toStrictEqual(MAIN_LINE)
		expect(info_lines).toContain(`run:chain 5630 — ran main:merge → ${REVIEW_NAMES}`)
	})

	it('runs the review stages without main:merge in a lane child', async () => {
		vi.mocked(lane_child_marker.is_child_of).mockReturnValue(true)

		await expect(run_chain_cli.run([ISSUE])).resolves.toBe(0)

		expect(ran()).toStrictEqual(MAIN_LINE.slice(1))
		expect(info_lines).toContain(`run:chain 5630 — ran ${REVIEW_NAMES}`)
	})

	it('stops at the first stage that exits non-zero and prints its next action', async () => {
		stop_at(CHECK_RELATED)

		await expect(run_chain_cli.run([ISSUE])).resolves.toBe(1)

		expect(ran()).toStrictEqual(MAIN_LINE.slice(0, 5))
		expect(info_lines).toContain('check:related out')
		expect(error_lines.join('\n')).toContain('run:chain 5630 — stopped at check:related (exit 2)')
		expect(error_lines.join('\n')).toContain(RESUME_PAST_SELFCHECK)
	})

	it('offers a self-check hit that is no defect the resume past it', async () => {
		stop_at(SELFCHECK)

		await run_chain_cli.run([ISSUE])

		expect(error_lines.join('\n')).toContain('rerun `pnpm josh run:chain 5630`;')
		expect(error_lines.join('\n')).toContain(RESUME_PAST_SELFCHECK)
	})
})

// joshuafolkken/kit#7727: ship's acceptance-map refusal asked before the review, not at ship's preflight;
// joshuafolkken/kit#9977: before any other stage of a lane child's chain.
describe('run_chain_cli.run — acceptance:check', () => {
	it('stops on a missing acceptance-map row before every other stage, naming the resume at acceptance:check', async () => {
		vi.mocked(lane_child_marker.is_child_of).mockReturnValue(true)
		stop_at(ACCEPTANCE_CHECK)

		await expect(run_chain_cli.run([ISSUE])).resolves.toBe(1)

		expect(ran()).toStrictEqual([[ACCEPTANCE_CHECK]])
		expect(error_lines.join('\n')).toContain(
			'run:chain 5630 — stopped at acceptance:check (exit 2)',
		)
		expect(error_lines.join('\n')).toContain(RESUME_AT_ACCEPTANCE)
	})
})

// The stages of one group stop together, so one run names every stop.
describe('run_chain_cli.run — every stop of a group in one run', () => {
	it('names a red check:related and a preflight refusal in one report', async () => {
		stop_at(CHECK_RELATED, PREFLIGHT_CHECK)

		await expect(run_chain_cli.run([ISSUE])).resolves.toBe(1)

		const report = error_lines.join('\n')

		expect(ran()).toStrictEqual(MAIN_LINE.slice(0, 5))
		expect(report).toContain(
			'run:chain 5630 — stopped at 2 stages: check:related (exit 2), preflight:check (exit 2)',
		)
		expect(report).toContain(
			`- check:related: fix the red check, then rerun ${RESUME_PAST_SELFCHECK}`,
		)
		expect(report).toContain('`pnpm josh run:chain 5630 --from preflight:check`')
	})

	it('records the first stop in the line fields and every stop in stops, in stage order', async () => {
		const record = vi.spyOn(lane_ledger_write, 'record_chain').mockResolvedValue()
		const failed = { reason: 'exit', exit_code: STOP_EXIT, cause: 'exit-other' }

		stop_at(PREFLIGHT_CHECK, CHECK_RELATED)
		await run_chain_cli.run([ISSUE])

		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({
				stage: CHECK_RELATED,
				...failed,
				stops: [
					{ stage: CHECK_RELATED, ...failed },
					{ stage: PREFLIGHT_CHECK, ...failed },
				],
			}),
		)
	})
})

describe('run_chain_cli.run — main:merge', () => {
	it('stops on a refused main:merge and points at settling it before a full rerun', async () => {
		stop_at(MAIN_MERGE)

		await expect(run_chain_cli.run([ISSUE])).resolves.toBe(1)

		expect(ran()).toStrictEqual([[MAIN_MERGE]])
		expect(error_lines.join('\n')).toContain(
			'next: settle what `main:merge` refused (`chain-rule.md` → "Orchestration facts single-sourced here"), then rerun `pnpm josh run:chain 5630`',
		)
	})

	// joshuafolkken/kit#7183: `lane:plan` warned once, so the chain reads no split notice and repeats none.
	it('goes on past main:merge to the review stages without repeating a size notice', async () => {
		const target = vi.spyOn(lane_ledger, 'target')

		await expect(run_chain_cli.run([ISSUE])).resolves.toBe(0)

		expect(ran()).toStrictEqual(MAIN_LINE)
		expect(target).not.toHaveBeenCalled()
		expect(error_lines.join('\n')).not.toMatch(/size warning|split notice/u)
	})
})

describe('run_chain_cli.run — resume and forwarding', () => {
	it('resumes at the stage --from names', async () => {
		await expect(run_chain_cli.run([ISSUE, FROM, RUN_REVIEW])).resolves.toBe(0)

		expect(ran()).toStrictEqual([[RUN_REVIEW]])
	})

	it('resumes at acceptance:check, then runs every review stage after it', async () => {
		await expect(run_chain_cli.run([ISSUE, FROM, ACCEPTANCE_CHECK])).resolves.toBe(0)

		expect(ran()).toStrictEqual(MAIN_LINE.slice(1))
	})

	it('forwards --unpinned-ok to run:review alone', async () => {
		await run_chain_cli.run([ISSUE, ...UNPINNED_OK])

		expect(ran().at(-1)).toStrictEqual([RUN_REVIEW, ...UNPINNED_OK])
		expect(ran()[0]).toStrictEqual([MAIN_MERGE])
	})

	// joshuafolkken/kit#7599: the metrics accept reason rides the same way, in one pass.
	it('forwards --accept-metrics to run:review alone, beside --unpinned-ok', async () => {
		await run_chain_cli.run([ISSUE, ...UNPINNED_OK, ...ACCEPT_METRICS])

		expect(ran().at(-1)).toStrictEqual([RUN_REVIEW, ...UNPINNED_OK, ...ACCEPT_METRICS])
		expect(ran().slice(0, -1).flat()).not.toContain(ACCEPT_METRICS[0])
	})
})

describe('run_chain_cli.run — refusals', () => {
	it.each([
		['no issue', []],
		['two issues', [ISSUE, '5631']],
		['a non-number', ['abc']],
		['an unknown flag', [ISSUE, '--bogus']],
		['--fixing without --join', [ISSUE, '--fixing']],
		['--accept-metrics on the join', [ISSUE, '--join', ...ACCEPT_METRICS]],
		['--ship without --join', [ISSUE, '--ship', TITLE]],
		['--ship without a title', [ISSUE, '--join', '--ship']],
		['--ship without an issue suffix', [ISSUE, '--join', '--ship', 'Title']],
		['--ship for another issue', [ISSUE, '--join', '--ship', 'Title #5631']],
		['--ship with opening flags', [ISSUE, '--join', '--ship', TITLE, ...ACCEPT_METRICS]],
	])('refuses %s with the usage and runs nothing', async (_label, argv) => {
		await expect(run_chain_cli.run(argv)).resolves.toBe(1)

		expect(josh_run_mock).not.toHaveBeenCalled()
		expect(error_lines.join('\n')).toContain(run_chain_cli.USAGE)
	})

	it('names the --accept-metrics reason in the usage', () => {
		expect(run_chain_cli.USAGE).toContain('[--accept-metrics "<reason>"]')
	})

	it('names the --join form in the usage', () => {
		expect(run_chain_cli.USAGE).toContain('<N> --join [--fixing] [--from <stage>]')
		expect(run_chain_cli.USAGE).toContain('[--ship "<title> #<N>"] [--unpinned-ok "<reason>"]')
	})

	it('refuses a --from no stage carries and runs nothing', async () => {
		await expect(run_chain_cli.run([ISSUE, FROM, RUN_CUT])).resolves.toBe(1)

		expect(josh_run_mock).not.toHaveBeenCalled()
		expect(error_lines.join('\n')).toContain('no stage run:cut')
	})
})

// joshuafolkken/kit#7024: every run writes one `chain` ledger line, a stop naming its stage and reason.
function recorded(): ReturnType<typeof vi.spyOn> {
	return vi.spyOn(lane_ledger_write, 'record_chain').mockResolvedValue()
}

describe('run_chain_cli.run — the ledger line', () => {
	it('records a stage that exited non-zero as an exit stop at that stage', async () => {
		const record = recorded()

		stop_at(CHECK_RELATED)
		await run_chain_cli.run([ISSUE])

		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({ issue: 5630, join: false, stage: CHECK_RELATED, reason: 'exit' }),
		)
	})

	it('records a finished run with no stage or reason', async () => {
		const record = recorded()

		await run_chain_cli.run([ISSUE])

		expect(record).toHaveBeenCalledWith({
			issue: 5630,
			join: false,
			elapsed_ms: expect.any(Number) as number,
			stages: expect.any(Array) as Array<unknown>,
		})
	})

	// joshuafolkken/kit#7736: the line carries each stage that ran, through the stopped one's group.
	it('records the stages that ran through the stopped one’s concurrent group', async () => {
		const record = recorded()

		stop_at(CHECK_RELATED)
		await run_chain_cli.run([ISSUE, FROM, CHECK_RELATED])

		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({
				stages: CHECK_GROUP.map((name) => expect.objectContaining({ name }) as unknown),
			}),
		)
	})

	it('records nothing when the arguments are refused', async () => {
		const record = recorded()

		await run_chain_cli.run([ISSUE, FROM, RUN_CUT])

		expect(record).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#8705: the opening runs as a background worker the call waits on for one chunk.
describe('run_chain_cli.run — the background opening', () => {
	it('hands the opening, --from included, to the background run with the call’s arguments', async () => {
		const open = vi.spyOn(run_chain_background, 'open').mockResolvedValue(PENDING_EXIT)
		const argv = [ISSUE, FROM, CHECK_RELATED]

		await expect(run_chain_cli.run(argv)).resolves.toBe(PENDING_EXIT)
		expect(open).toHaveBeenCalledWith(worker(OPENING), argv)
		expect(ran()).toStrictEqual([])
	})

	it('runs the stages in place in the worker and leaves its exit code for the wait', async () => {
		const finish = vi.spyOn(run_chain_background, 'finish').mockReturnValue()

		stop_at(CHECK_RELATED)
		await run_chain_cli.run([ISSUE, run_chain_background.WORKER_FLAG])

		expect(finish).toHaveBeenCalledWith(worker(OPENING), 1)
	})

	it('waits on an unread opening worker before a join runs any stage', async () => {
		vi.spyOn(run_chain_background, 'has_worker').mockReturnValue(true)
		const open = vi.spyOn(run_chain_background, 'open').mockResolvedValue(STOP_EXIT)

		await expect(run_chain_cli.run([ISSUE, '--join'])).resolves.toBe(STOP_EXIT)
		expect(open).toHaveBeenCalledExactlyOnceWith(worker(OPENING), [ISSUE, '--join'])
		expect(ran()).toStrictEqual([])
	})
})

// joshuafolkken/kit#8761: the join runs as its own background worker, never in the call's foreground.
describe('run_chain_cli.run — the background join (ac-40e0ddab)', () => {
	it('starts the join’s own worker after an unread opening worker that ended green', async () => {
		vi.spyOn(run_chain_background, 'has_worker').mockReturnValue(true)
		const open = vi.spyOn(run_chain_background, 'open').mockResolvedValue(0)
		const argv = [ISSUE, '--join', '--ship', TITLE]

		await run_chain_cli.run(argv)

		expect(open.mock.calls).toStrictEqual([
			[worker(OPENING), argv],
			[worker(JOIN), argv],
		])
		expect(ran()).toStrictEqual([])
	})

	it('hands a join with no unread opening worker to its own worker', async () => {
		vi.spyOn(run_chain_background, 'has_worker').mockReturnValue(false)
		const open = vi.spyOn(run_chain_background, 'open').mockResolvedValue(PENDING_EXIT)

		await expect(run_chain_cli.run([ISSUE, '--join'])).resolves.toBe(PENDING_EXIT)
		expect(open).toHaveBeenCalledExactlyOnceWith(worker(JOIN), [ISSUE, '--join'])
		expect(ran()).toStrictEqual([])
	})

	it('runs the join stages in place in its worker and leaves the exit code on the join’s files', async () => {
		const finish = vi.spyOn(run_chain_background, 'finish').mockReturnValue()

		josh_run_mock.mockResolvedValue({ code: STOP_EXIT, out: '' })
		const code = await run_chain_cli.run([ISSUE, '--join', run_chain_background.WORKER_FLAG])

		expect(ran()).toHaveLength(1)
		expect(finish).toHaveBeenCalledExactlyOnceWith(worker(JOIN), code)
	})
})

describe('run_chain_cli.run — a worker’s session', () => {
	it('runs its stages under the session id the call forwarded, which the detached launch stripped', async () => {
		const session_id = 'session-8761'

		vi.spyOn(run_chain_background, 'finish').mockReturnValue()
		vi.stubEnv('CLAUDE_CODE_SESSION_ID', undefined)
		vi.stubEnv('JOSH_RUN_CHAIN_SESSION_ID', session_id)
		josh_run_mock.mockResolvedValue({ code: STOP_EXIT, out: '' })

		await run_chain_cli.run([ISSUE, '--join', run_chain_background.WORKER_FLAG])

		expect(process.env['CLAUDE_CODE_SESSION_ID']).toBe(session_id)
	})
})
