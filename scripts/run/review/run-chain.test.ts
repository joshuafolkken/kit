import { derive_check } from '#scripts/document/derive-check'
import { lane_implement_signals_record } from '#scripts/lane/lane-implement-signals-record'
import { lane_ledger_write_chain_stage } from '#scripts/lane/lane-ledger-write-chain-stage'
import { lane_phase } from '#scripts/lane/lane-phase'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_chain, type ChainStage, type StageRunner } from './run-chain'
import { run_review } from './run-review'

const SELFCHECK = 'review:selfcheck'
const CHECK_RELATED = 'check:related'
const ACCEPTANCE_CHECK = 'acceptance:check'
const PREFLIGHT_CHECK = 'preflight:check'
const EXPORTS_UNUSED = 'exports:unused'
const GUARD_TESTS = 'guard-tests'
const BEFORE_REVIEW = [PREFLIGHT_CHECK, EXPORTS_UNUSED, GUARD_TESTS]
// check:related and the preflight stage that runs beside it.
const CHECK_GROUP_NAMES = [CHECK_RELATED, PREFLIGHT_CHECK]
// The acceptance map runs alone first, then the self-check (joshuafolkken/kit#9977).
const OPENING_NAMES = [ACCEPTANCE_CHECK, SELFCHECK]
const RUN_REVIEW = 'run:review'
const RUN_CUT = 'run:cut'
const [DERIVE_CHECK] = derive_check.DERIVE_CHECK_ARGV
const ISSUE = '5630'
const STOP_EXIT = 2
const STAGE_MS = 7_200_000
const START_MS = Date.parse('2026-01-01T00:00:00.000Z')

// A gate group records the implement signals; these runs read and write no real event stream.
beforeEach(() => {
	vi.spyOn(lane_implement_signals_record, 'record').mockResolvedValue(undefined)
})

function stage_named(name: string): ChainStage {
	const stage = run_chain.main_line_stages([], false).find((candidate) => candidate.name === name)

	if (stage === undefined) throw new Error(`no stage ${name}`)

	return stage
}

function failing(codes: Record<string, number>): StageRunner {
	return async (argv) => ({ code: codes[argv[0] ?? ''] ?? 0, out: argv[0] ?? '' })
}

describe('run_chain', () => {
	it('keeps main:merge out of the review stages a lane child runs', () => {
		expect(run_chain.review_stages([], false).map((stage) => stage.name)).toStrictEqual([
			...OPENING_NAMES,
			CHECK_RELATED,
			...BEFORE_REVIEW,
			RUN_REVIEW,
		])
	})

	it('never carries run:cut, which is issued alone', () => {
		const argv = run_chain.main_line_stages([], true).flatMap((stage) => stage.argv)

		expect(argv).not.toContain(RUN_CUT)
	})

	it('answers undefined for a --from no stage carries', () => {
		expect(run_chain.stages_from(run_chain.main_line_stages([], false), RUN_CUT)).toBeUndefined()
	})
})

describe('run_chain — a run', () => {
	it('times each stage that ran in order, the stopped stage included', async () => {
		const runner = vi.fn<StageRunner>(async (argv) => ({
			code: argv[0] === CHECK_RELATED ? STOP_EXIT : 0,
			out: '',
		}))
		const stages = run_chain.review_stages([], false)
		const chain = await run_chain.run_stages(stages, ISSUE, vi.fn(), runner)

		expect(chain.stop?.stage.name).toBe(CHECK_RELATED)
		expect(chain.stages.map((stage) => stage.name)).toStrictEqual([
			...OPENING_NAMES,
			...CHECK_GROUP_NAMES,
		])
		expect(chain.stages.every((stage) => stage.elapsed_ms >= 0)).toBe(true)
		expect(chain.stages.some((stage) => Number.isNaN(Date.parse(stage.at)))).toBe(false)
	})

	it('runs no command for a stage with no argv, only its hold', async () => {
		const runner = vi.fn<StageRunner>(async () => ({ code: 0, out: '' }))
		const hold = vi.fn(async () => ({ notice: 'held', next: () => 'fix it' }))
		const stage: ChainStage = { name: 'recheck', argv: [], next: () => '', hold }
		const chain = await run_chain.run_stages([stage], ISSUE, vi.fn(), runner)

		expect(runner).not.toHaveBeenCalled()
		expect(hold).toHaveBeenCalledWith(ISSUE)
		expect(chain.stop?.notice).toBe('held')
	})
})

// joshuafolkken/kit#8286: a ledger line per stage as it ends, the stopped stage's included.
describe('run_chain — the chain-stage ledger lines', () => {
	// The stopped stage's concurrent group (check:related's) ran whole, so its members' lines follow it.
	it('appends one chain-stage line as each stage ends, the stopped one marked stopped', async () => {
		const record = vi
			.spyOn(lane_ledger_write_chain_stage, 'record_chain_stage')
			.mockResolvedValue(undefined)
		const runner = vi.fn<StageRunner>(async (argv) => ({
			code: argv[0] === CHECK_RELATED ? STOP_EXIT : 0,
			out: '',
		}))

		await run_chain.run_stages(run_chain.review_stages([], false), ISSUE, vi.fn(), runner)

		expect(record.mock.calls.map(([line]) => [line.issue, line.name, line.result])).toStrictEqual([
			[Number(ISSUE), ACCEPTANCE_CHECK, 'passed'],
			[Number(ISSUE), SELFCHECK, 'passed'],
			[Number(ISSUE), CHECK_RELATED, 'stopped'],
			[Number(ISSUE), PREFLIGHT_CHECK, 'passed'],
		])
		expect(record.mock.calls.every(([line]) => !Number.isNaN(Date.parse(line.at)))).toBe(true)
		record.mockRestore()
	})
})

// The ledger tail scans back by `at`, so a line dated at a long stage's start would stop it early.
describe('run_chain — the chain-stage line date', () => {
	it('dates each chain-stage line at its stage end, the chain entry at its start', async () => {
		const record = vi
			.spyOn(lane_ledger_write_chain_stage, 'record_chain_stage')
			.mockResolvedValue(undefined)

		vi.useFakeTimers({ toFake: ['Date'], now: START_MS })
		const runner = vi.fn<StageRunner>(async () => {
			vi.setSystemTime(START_MS + STAGE_MS)

			return { code: 0, out: '' }
		})
		const chain = await run_chain.run_stages([stage_named(SELFCHECK)], ISSUE, vi.fn(), runner)

		vi.useRealTimers()
		expect(chain.stages).toStrictEqual([
			{ name: SELFCHECK, at: new Date(START_MS).toISOString(), elapsed_ms: STAGE_MS },
		])
		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({ at: new Date(START_MS + STAGE_MS).toISOString() }),
		)
		record.mockRestore()
	})
})

describe('run_chain — a held stage and the reports', () => {
	it('marks a stage stopped on a hold', async () => {
		const record = vi
			.spyOn(lane_ledger_write_chain_stage, 'record_chain_stage')
			.mockResolvedValue(undefined)
		const hold = vi.fn(async () => ({ notice: 'on hold', next: () => '' }))
		const stage: ChainStage = { name: RUN_REVIEW, argv: [], next: () => '', hold }

		await run_chain.run_stages([stage], ISSUE, vi.fn())

		expect(record.mock.calls.map(([line]) => line.result)).toStrictEqual(['stopped'])
		record.mockRestore()
	})

	// joshuafolkken/kit#8705: a wait cut at the chunk is no stop.
	it('marks a stage whose wait was cut at the chunk pending, not stopped', async () => {
		const record = vi
			.spyOn(lane_ledger_write_chain_stage, 'record_chain_stage')
			.mockResolvedValue(undefined)
		const stage: ChainStage = { name: RUN_REVIEW, argv: [RUN_REVIEW], next: () => '' }
		const runner = vi.fn<StageRunner>(async () => ({
			code: run_review.PENDING_EXIT_CODE,
			out: '',
		}))

		await run_chain.run_stages([stage], ISSUE, vi.fn(), runner)

		expect(record.mock.calls.map(([line]) => line.result)).toStrictEqual(['pending'])
		record.mockRestore()
	})

	it('opens the stop report with the invocation, not an Issue citation', () => {
		const stage = stage_named(RUN_REVIEW)
		const stop = { stage, code: STOP_EXIT, next: stage.next }

		expect(run_chain.stop_report(stop, ISSUE)).toMatch(/^run:chain 5630 — stopped at run:review/u)
	})
})

const RERUN_REVIEW = '--from run:review'

async function review_stop_report(code: number): Promise<string> {
	const { stop } = await run_chain.run_stages(
		[stage_named(RUN_REVIEW)],
		ISSUE,
		vi.fn(),
		async () => ({ code, out: '' }),
	)

	if (stop === undefined) throw new Error('no stop')

	return run_chain.stop_report(stop, ISSUE)
}

// joshuafolkken/kit#9339: a lane child's reopen refused as the ship's round names the ship.
describe('run_chain — the lane child handover refusal', () => {
	it('points the next step at the ship, not a rerun of run:review (ac-f306a34c)', async () => {
		const report = await review_stop_report(run_review.HANDOVER_EXIT_CODE)

		expect(report).toContain('next: hand over to `pnpm josh ship --detach --review')
		expect(report).not.toContain(RERUN_REVIEW)
	})

	it('keeps the rerun for every other refusal of run:review', async () => {
		await expect(review_stop_report(STOP_EXIT)).resolves.toContain(RERUN_REVIEW)
	})
})

// joshuafolkken/kit#7728: a hand-edited generated page stops the chain before the review.
describe('run_chain — the generated pages', () => {
	const stages = run_chain.review_stages([], true)

	it('checks them in kit after the check:related group, with the argv the pre-detach runs', () => {
		expect(stages.map((stage) => stage.name)).toStrictEqual([
			...OPENING_NAMES,
			...CHECK_GROUP_NAMES,
			DERIVE_CHECK,
			EXPORTS_UNUSED,
			GUARD_TESTS,
			RUN_REVIEW,
		])
		expect(stages.map((stage) => stage.argv)).toContainEqual(derive_check.DERIVE_CHECK_ARGV)
	})

	it('stops at the check without running run:review when a page drifted', async () => {
		const runner = vi.fn<StageRunner>(async (argv) => ({
			code: argv[0] === DERIVE_CHECK ? STOP_EXIT : 0,
			out: '',
		}))
		const chain = await run_chain.run_stages(stages, ISSUE, vi.fn(), runner)

		expect(chain.stop?.stage.name).toBe(DERIVE_CHECK)
		expect(runner).not.toHaveBeenCalledWith([RUN_REVIEW])
	})

	it('runs through run:review when the pages match', async () => {
		const runner = vi.fn<StageRunner>(async () => ({ code: 0, out: '' }))
		const chain = await run_chain.run_stages(stages, ISSUE, vi.fn(), runner)

		expect(chain.stop).toBeUndefined()
		expect(runner).toHaveBeenCalledWith([RUN_REVIEW])
	})
})

// joshuafolkken/kit#7727: ship's acceptance-map refusal asked before the review; joshuafolkken/kit#9977:
// first and alone, before the self-check and check:related.
describe('run_chain — acceptance:check', () => {
	it('opens the review stages with the acceptance map, alone, in the lane child and main line', () => {
		expect(run_chain.review_stages([], true)[0]?.name).toBe(ACCEPTANCE_CHECK)
		expect(run_chain.main_line_stages([], true)[1]?.name).toBe(ACCEPTANCE_CHECK)
		expect(stage_named(ACCEPTANCE_CHECK).concurrent).toBeUndefined()
	})

	it('stops on an unchecked row before the self-check, check:related and run:review', async () => {
		const runner = vi.fn<StageRunner>(failing({ [ACCEPTANCE_CHECK]: 1 }))
		const stages = run_chain.review_stages([], true)
		const chain = await run_chain.run_stages(stages, ISSUE, vi.fn(), runner)

		expect(chain.stop?.stage.name).toBe(ACCEPTANCE_CHECK)
		expect(runner.mock.calls.map(([argv]) => argv)).toStrictEqual([[ACCEPTANCE_CHECK]])
	})

	it('resumes a stop at acceptance:check from that stage', () => {
		const stage = stage_named(ACCEPTANCE_CHECK)
		const stop = { stage, code: STOP_EXIT, next: stage.next }

		expect(run_chain.stop_report(stop, ISSUE)).toContain(
			'`pnpm josh run:chain 5630 --from acceptance:check`',
		)
	})
})

// joshuafolkken/kit#7773: ship's remaining preflight and pre-detach refusals asked before the review.
describe('run_chain — the ship refusals before the review', () => {
	const stages = run_chain.review_stages([], true)

	it.each([PREFLIGHT_CHECK, EXPORTS_UNUSED, GUARD_TESTS])(
		'stops at %s without running run:review, resuming from it',
		async (name) => {
			const stage = stage_named(name)
			const [command] = stage.argv
			const runner = vi.fn<StageRunner>(async (argv) => ({
				code: argv[0] === command ? STOP_EXIT : 0,
				out: '',
			}))
			const chain = await run_chain.run_stages(stages, ISSUE, vi.fn(), runner)

			expect(chain.stop?.stage.name).toBe(name)
			expect(runner).not.toHaveBeenCalledWith([RUN_REVIEW])
			expect(run_chain.stop_report({ stage, code: STOP_EXIT, next: stage.next }, ISSUE)).toContain(
				`--from ${name}\``,
			)
		},
	)

	it('runs the ship pre-detach argv for exports:unused and the guard tests', () => {
		expect(stage_named(EXPORTS_UNUSED).argv).toStrictEqual([EXPORTS_UNUSED])
		expect(stage_named(GUARD_TESTS).argv.slice(0, 2)).toStrictEqual([
			'test:unit',
			'--passWithNoTests',
		])
	})

	it('runs through run:review when every refusal passes', async () => {
		const runner = vi.fn<StageRunner>(async () => ({ code: 0, out: '' }))
		const chain = await run_chain.run_stages(stages, ISSUE, vi.fn(), runner)

		expect(chain.stop).toBeUndefined()
		expect(runner).toHaveBeenCalledWith([PREFLIGHT_CHECK])
		expect(runner).toHaveBeenLastCalledWith([RUN_REVIEW])
	})
})

// joshuafolkken/kit#9140: the read-only pre-detach pair runs together after the tree-writing stages.
const PAIR = [stage_named(EXPORTS_UNUSED), stage_named(GUARD_TESTS)]
const COMMANDS = PAIR.map((stage) => stage.argv[0])
const TEST_UNIT = 'test:unit'

describe('run_chain — the concurrent stages', () => {
	it('starts each stage of the pair before either ends', async () => {
		const events: Array<string> = []
		const runner = vi.fn<StageRunner>(async () => {
			events.push('start')
			await new Promise((resolve) => setTimeout(resolve, 1))
			events.push('end')

			return { code: 0, out: '' }
		})
		const chain = await run_chain.run_stages(PAIR, ISSUE, vi.fn(), runner)

		expect(runner.mock.calls.map(([argv]) => argv[0])).toStrictEqual(COMMANDS)
		expect(events).toStrictEqual(['start', 'start', 'end', 'end'])
		expect(chain.stop).toBeUndefined()
	})

	it.each([
		[{ [TEST_UNIT]: STOP_EXIT }, GUARD_TESTS],
		[{ [EXPORTS_UNUSED]: STOP_EXIT, [TEST_UNIT]: 1 }, EXPORTS_UNUSED],
	])('reports the first stopped stage in stage order with its exit code', async (codes, name) => {
		const chain = await run_chain.run_stages(PAIR, ISSUE, vi.fn(), failing(codes))

		expect(chain.stop?.stage.name).toBe(name)
		expect(chain.stop?.code).toBe(STOP_EXIT)
	})
})

describe('run_chain — the concurrent stages beside the serial ones', () => {
	it('prints the outputs in stage order whatever order the stages end in', async () => {
		const print = vi.fn()
		const runner = vi.fn<StageRunner>(async (argv) => {
			if (argv[0] === EXPORTS_UNUSED) await new Promise((resolve) => setTimeout(resolve, 1))

			return { code: 0, out: argv[0] ?? '' }
		})

		await run_chain.run_stages(PAIR, ISSUE, print, runner)

		expect(print.mock.calls.map(([text]) => text)).toStrictEqual(COMMANDS)
	})

	it('starts the pair only after the check:related group ends, though both are adjacent', async () => {
		const order: Array<string> = []
		const runner = vi.fn<StageRunner>(async (argv) => {
			order.push(`start ${argv[0] ?? ''}`)
			await Promise.resolve()
			order.push(`end ${argv[0] ?? ''}`)

			return { code: 0, out: '' }
		})

		await run_chain.run_stages([stage_named(CHECK_RELATED), ...PAIR], ISSUE, vi.fn(), runner)
		expect(order.slice(0, 3)).toStrictEqual([
			`start ${CHECK_RELATED}`,
			`end ${CHECK_RELATED}`,
			`start ${EXPORTS_UNUSED}`,
		])
	})
})

// The preflight stage runs beside check:related, and one run names every stop of the group.
const CHECK_GROUP = CHECK_GROUP_NAMES.map((name) => stage_named(name))

describe('run_chain — the check:related group', () => {
	it('starts the preflight stage before check:related ends', async () => {
		const events: Array<string> = []
		const runner = vi.fn<StageRunner>(async (argv) => {
			events.push(`start ${argv[0] ?? ''}`)
			await new Promise((resolve) => setTimeout(resolve, 1))
			events.push(`end ${argv[0] ?? ''}`)

			return { code: 0, out: '' }
		})

		await run_chain.run_stages(CHECK_GROUP, ISSUE, vi.fn(), runner)
		expect(events.slice(0, CHECK_GROUP_NAMES.length)).toStrictEqual(
			CHECK_GROUP_NAMES.map((name) => `start ${name}`),
		)
	})

	it('keeps every stop of the group in stage order, the first as the run stop', async () => {
		const codes = { [PREFLIGHT_CHECK]: 1, [CHECK_RELATED]: STOP_EXIT }
		const chain = await run_chain.run_stages(CHECK_GROUP, ISSUE, vi.fn(), failing(codes))

		expect(chain.stops.map((stop) => stop.stage.name)).toStrictEqual([
			CHECK_RELATED,
			PREFLIGHT_CHECK,
		])
		expect(chain.stop?.stage.name).toBe(CHECK_RELATED)
	})

	it('runs no later group once one stopped', async () => {
		const runner = vi.fn<StageRunner>(failing({ [ACCEPTANCE_CHECK]: STOP_EXIT }))
		const stages = run_chain.review_stages([], false)

		await run_chain.run_stages(stages, ISSUE, vi.fn(), runner)
		expect(runner).not.toHaveBeenCalledWith([EXPORTS_UNUSED])
		expect(runner).not.toHaveBeenCalledWith([RUN_REVIEW])
	})

	it('answers an empty stop list for a run that went through', async () => {
		const chain = await run_chain.run_stages(CHECK_GROUP, ISSUE, vi.fn(), failing({}))

		expect(chain.stops).toStrictEqual([])
	})
})

describe('run_chain.stops_report', () => {
	const acceptance = stage_named(ACCEPTANCE_CHECK)
	const check = stage_named(CHECK_RELATED)
	const stops = [
		{ stage: check, code: STOP_EXIT, next: check.next },
		{ stage: acceptance, code: 1, next: acceptance.next },
	]

	it('reads a lone stop as stop_report does', () => {
		const [first] = stops

		if (first === undefined) throw new Error('no stop')
		expect(run_chain.stops_report([first], ISSUE)).toBe(run_chain.stop_report(first, ISSUE))
	})

	it('names every stop with its own next action and the rerun to take', () => {
		const report = run_chain.stops_report(stops, ISSUE)

		expect(report.split('\n')).toStrictEqual([
			`run:chain ${ISSUE} — stopped at 2 stages: ${CHECK_RELATED} (exit 2), ${ACCEPTANCE_CHECK} (exit 1)`,
			`next: settle each stop below, then take the rerun named first (${CHECK_RELATED}), which asks the others again`,
			`- ${CHECK_RELATED}: ${check.next(ISSUE)}`,
			`- ${ACCEPTANCE_CHECK}: ${acceptance.next(ISSUE)}`,
		])
	})

	it('answers nothing for no stop', () => {
		expect(run_chain.stops_report([], ISSUE)).toBe('')
	})
})

const NAME = 'finish-speed'
const WIP_FINISH = 'wip:finish'

// `wip:finish` has no issue: its runs keep no ledger line and mark no board phase.
describe('run_chain.run_untraced', () => {
	it('stops as run_stages does, writing no ledger line and no phase', async () => {
		const record = vi.spyOn(lane_ledger_write_chain_stage, 'record_chain_stage')
		const mark = vi.spyOn(lane_phase, 'mark_phase')
		const runner = vi.fn<StageRunner>(async (argv) => ({
			code: argv[0] === CHECK_RELATED ? STOP_EXIT : 0,
			out: '',
		}))
		const chain = await run_chain.run_untraced(
			run_chain.review_stages([], false),
			NAME,
			vi.fn(),
			runner,
		)

		expect(chain.stop?.stage.name).toBe(CHECK_RELATED)
		expect(chain.stages.map((stage) => stage.name)).toStrictEqual([
			...OPENING_NAMES,
			...CHECK_GROUP_NAMES,
		])
		expect(record).not.toHaveBeenCalled()
		expect(mark).not.toHaveBeenCalled()
	})

	it('opens its reports with the command it is given', () => {
		const stage = stage_named(SELFCHECK)
		const stop = { stage, code: STOP_EXIT, next: (): string => 'fix' }

		expect(run_chain.done_report([stage], NAME, WIP_FINISH)).toBe(
			`${WIP_FINISH} ${NAME} — ran ${SELFCHECK}`,
		)
		expect(run_chain.stop_report(stop, NAME, WIP_FINISH)).toBe(
			`${WIP_FINISH} ${NAME} — stopped at ${SELFCHECK} (exit ${String(STOP_EXIT)})\nnext: fix`,
		)
	})
})

describe('run_chain.done_report — a run that was timed', () => {
	it('names each stage that ran with its elapsed time', () => {
		const elapsed_ms = 1300
		const ran = { name: SELFCHECK, at: '2026-12-17T00:00:00.000Z', elapsed_ms }

		expect(run_chain.done_report([ran], NAME, WIP_FINISH)).toBe(
			`${WIP_FINISH} ${NAME} — ran ${SELFCHECK} 1.3 s`,
		)
	})
})
