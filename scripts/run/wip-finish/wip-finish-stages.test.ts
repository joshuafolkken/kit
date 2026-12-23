import { metrics_totals } from '#scripts/gate/metrics-totals'
import { buffered_process } from '#scripts/lib/buffered-process'
import { wip_verdict_interaction } from '#scripts/run/wip-verdict/wip-verdict-interaction'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { wip_finish_stages, type FinishMode } from './wip-finish-stages'

const NAME = 'finish-speed'
const CHECKPOINT = 'git:checkpoint'
const GATE = 'gate'
const BRIEF = 'review:brief'
const ROUND_FLAG = '--round'
const CHECK_RELATED = 'check:related'
const MAIN_MERGE = 'main:merge'
const METRICS = 'metrics-totals'
const FIRST_HALF = [MAIN_MERGE, METRICS, CHECK_RELATED, CHECKPOINT]
const LANE_LIMIT = 'lane:limit'
const SELFCHECK = 'review:selfcheck'
const SECOND_HALF = [LANE_LIMIT, GATE, SELFCHECK, BRIEF]
const COMMAND = `pnpm josh wip:finish ${NAME}`
const GROWN_OUTPUT = 'josh metrics: 1 total(s) grew'

function mode_of(overrides: Partial<FinishMode> = {}): FinishMode {
	return {
		name: NAME,
		is_after_go: false,
		round: 1,
		is_unconfirmed: false,
		...overrides,
	}
}

function names(mode: FinishMode): ReadonlyArray<string> {
	return wip_finish_stages.stages_of(mode, vi.fn()).map((stage) => stage.name)
}

// Every stage of the mode's run: a first-half mode is widened to both halves.
function stage_of(
	mode: FinishMode,
	name: string,
	print: (text: string) => void = vi.fn(),
): ReturnType<typeof wip_finish_stages.stages_of>[number] {
	const all = mode.is_after_go ? mode : { ...mode, is_unconfirmed: true }
	const stage = wip_finish_stages.stages_of(all, print).find((each) => each.name === name)

	if (stage === undefined) throw new Error(`no stage ${name}`)

	return stage
}

afterEach(() => {
	vi.restoreAllMocks()
})

// The owner's go splits the finish: the first half ends at the report, `--after-go` runs the rest,
// and `--no-confirm` runs both where no confirmation is needed.
describe('wip_finish_stages.stages_of', () => {
	it('runs the merge, the totals, the related checks and the checkpoint before the go', () => {
		expect(names(mode_of())).toStrictEqual(FIRST_HALF)
	})

	it('runs lane:limit, the gate, the selfcheck and the brief after the go, with no merge', () => {
		expect(names(mode_of({ is_after_go: true }))).toStrictEqual(SECOND_HALF)
	})

	it('runs both halves in one list, merging once, where no confirmation is needed', () => {
		expect(names(mode_of({ is_unconfirmed: true }))).toStrictEqual([...FIRST_HALF, ...SECOND_HALF])
	})

	it('opens round 2 on the merge as well', () => {
		expect(names(mode_of({ is_unconfirmed: true, round: 2 }))[0]).toBe(MAIN_MERGE)
	})

	it('takes main in with the main:merge command itself, every first half', () => {
		expect(stage_of(mode_of(), MAIN_MERGE).argv).toStrictEqual([MAIN_MERGE])
		expect(stage_of(mode_of(), MAIN_MERGE).hold).toBeUndefined()
	})

	it('carries no install: the producer installs before the command can run', () => {
		const mode = mode_of({ is_unconfirmed: true })
		const argv = wip_finish_stages.stages_of(mode, vi.fn()).flatMap((each) => each.argv)

		expect(argv).not.toContain('install')
	})

	it('gates the whole tree and checkpoints the named branch', () => {
		expect(stage_of(mode_of(), GATE).argv).toStrictEqual([GATE, '--whole-tree'])
		expect(stage_of(mode_of(), CHECKPOINT).argv.slice(0, 2)).toStrictEqual([CHECKPOINT, NAME])
	})

	it.each([2, 3, 4, 5])('passes round %i to the brief, round 1 none', (round) => {
		const argv = [BRIEF, ROUND_FLAG, String(round)]

		expect(stage_of(mode_of({ round }), BRIEF).argv).toStrictEqual(argv)
		expect(stage_of(mode_of(), BRIEF).argv).toStrictEqual([BRIEF])
	})
})

describe('wip_finish_stages — the next actions', () => {
	it('reruns the half it stopped in, with its round', () => {
		const mode = mode_of({ is_after_go: true, round: 2 })

		expect(stage_of(mode, BRIEF).next(NAME)).toContain(`${COMMAND} --after-go --round 2`)
	})

	// joshuafolkken/kit#9993: a q2 false positive is dismissed, no longer carried to the finish report.
	it('names the --dismiss way out of a red selfcheck', () => {
		expect(stage_of(mode_of({ is_after_go: true }), SELFCHECK).next(NAME)).toContain(
			'`review:selfcheck --dismiss <path>:<line>=<reason>`',
		)
	})

	it('sends a red gate back to the first half, whose checks the fix stales', () => {
		expect(stage_of(mode_of({ is_after_go: true }), GATE).next(NAME)).toContain(
			`then rerun \`${COMMAND}\``,
		)
	})

	// `main:merge`'s own refusal names `josh git -y`, which a producer may not run.
	it('names the checkpoint, never josh git, after a stopped merge', () => {
		const next = stage_of(mode_of(), MAIN_MERGE).next(NAME)

		expect(next).toContain(
			`remove the markers and run \`pnpm josh git:checkpoint ${NAME} "merge main"\``,
		)
		expect(next).toContain(
			`staged or overlapping work, run \`pnpm josh git:checkpoint ${NAME} "<what>"\``,
		)
		expect(next).toContain(`then rerun \`${COMMAND} --no-confirm\``)
		expect(next).not.toContain('git -y')
	})

	it('keeps --no-confirm on a first-half rerun of an unconfirmed run', () => {
		const mode = mode_of({ is_unconfirmed: true })

		expect(stage_of(mode, CHECK_RELATED).next(NAME)).toContain(`rerun \`${COMMAND} --no-confirm\``)
		expect(stage_of(mode, BRIEF).next(NAME)).toContain(`rerun \`${COMMAND} --after-go\``)
	})
})

describe('wip_finish_stages.reaches_brief', () => {
	it.each([
		[{}, false],
		[{ is_after_go: true }, true],
		[{ is_unconfirmed: true }, true],
	])('reads %o as reaching the brief: %s', (overrides, expected) => {
		expect(wip_finish_stages.reaches_brief(mode_of(overrides))).toBe(expected)
	})
})

describe('wip_finish_stages.done_next', () => {
	it('names the report and the go after the first half', () => {
		expect(wip_finish_stages.done_next(mode_of(), false)).toBe(
			`report the build and wait for the owner's go, then run \`${COMMAND} --after-go\``,
		)
	})

	// The review, its attest and the verdict are the main line's, never the producer's next step.
	it.each([{ round: 1 }, { round: 3 }, { round: 5 }])(
		'hands the brief to the main line and names no attest or verdict (%o)',
		(round) => {
			const next = wip_finish_stages.done_next(mode_of({ is_after_go: true, ...round }), true)

			expect(next).toContain('report this brief to the main line, which runs the review')
			expect(next).not.toContain('review:attest')
			expect(next).not.toContain('wip:verdict')
		},
	)
})

describe('wip_finish_stages.done_next — the trigger line', () => {
	it.each([
		[1, 'trigger: initial — '],
		[2, 'trigger: round-2 — '],
	])('round %i names the reviewer prompt lead `%s`, trailing space kept', (round, lead) => {
		const next = wip_finish_stages.done_next(mode_of({ is_after_go: true, round }), false)

		expect(next).toContain(`open the reviewer prompt with \`${lead}\``)
	})
})

describe('wip_finish_stages.done_next — the interaction trigger', () => {
	it('names the interaction lead for the separate interaction brief', () => {
		const next = wip_finish_stages.done_next(mode_of({ is_after_go: true }), true)

		expect(next).toContain('whose prompt opens with `trigger: interaction — `')
	})
})

describe('wip_finish_stages.done_next — the round cap', () => {
	it('offers the next round after a fix up to round 4', () => {
		const next = wip_finish_stages.done_next(mode_of({ is_after_go: true, round: 4 }), false)

		expect(next).toContain('--round 5`, reporting the fix after')
		expect(next).not.toContain('fix none of its findings')
	})

	// wip:verdict refuses a tree no attested review read, so a fix after the cap would leave no verdict.
	it('offers no further round after round 5 and fixes none of its findings', () => {
		const mode = mode_of({ is_after_go: true, round: 5 })
		const next = wip_finish_stages.done_next(mode, false)

		expect(next).toContain('this is the last round (5): fix none of its findings')
		expect(next).toContain('`"<disposition> <category>:<severity>:<file>"`')
		expect(next).toContain(
			'a Low `dropped` or `filed:#<N>`, a factually wrong one `false-positive`',
		)
		expect(next).toContain("fixing a Medium or High needs the owner's call for a further review")
		expect(next).not.toContain('--round 6')
		expect(next).not.toContain('commit and report')
	})

	it.each([
		[1, 2],
		[2, 3],
	])('sends a round-%i review fix straight into round %i without a second go', (round, after) => {
		const next = wip_finish_stages.done_next(mode_of({ is_after_go: true, round }), false)

		expect(next).toContain(`at once run \`${COMMAND} --no-confirm --round ${String(after)}\``)
		expect(next).not.toContain('this is the last round')
		expect(next).not.toContain("owner's go")
	})
})

// The selfcheck lists the interaction questions inside the code brief, so a due pass is named apart.
describe('wip_finish_stages.done_next — the interaction review', () => {
	const SEPARATE = 'the change also needs the interaction review, a separate brief'

	it.each([{ round: 1 }, { round: 2 }])(
		'names its own brief, submit and attest before the verdict where it is due (%o)',
		(round) => {
			const next = wip_finish_stages.done_next(mode_of({ is_after_go: true, ...round }), true)

			expect(next).toContain(SEPARATE)
			expect(next).toContain(`${wip_verdict_interaction.ROUTE}, before the verdict`)
		},
	)

	it('names it nowhere it is not due, nor before the go', () => {
		expect(wip_finish_stages.done_next(mode_of({ is_after_go: true }), false)).not.toContain(
			SEPARATE,
		)
		expect(wip_finish_stages.done_next(mode_of(), true)).not.toContain(SEPARATE)
	})
})

// The totals check is `run:review`'s own judgment: a growth stops with its output and the accept step.
describe('wip_finish_stages — the metrics stage', () => {
	it('stops with the totals output and names the --accept-metrics rerun', async () => {
		vi.spyOn(metrics_totals, 'totals_check').mockResolvedValue({
			output: GROWN_OUTPUT,
			exit_code: 1,
			elapsed_ms: 0,
		})
		const print = vi.fn()
		const stage = stage_of(mode_of({ round: 2 }), METRICS, print)
		const stop = await stage.hold?.(NAME)

		expect(print).toHaveBeenCalledWith(GROWN_OUTPUT)
		expect(stop?.notice).toBe('a metrics total grew past its approval')
		expect(stop?.next(NAME)).toContain(
			`\`${COMMAND} --no-confirm --accept-metrics '<why>' --round 2\``,
		)
	})

	it('goes on when no total grew', async () => {
		vi.spyOn(metrics_totals, 'totals_check').mockResolvedValue({
			output: '',
			exit_code: 0,
			elapsed_ms: 0,
		})
		const stage = stage_of(mode_of(), METRICS)

		await expect(stage.hold?.(NAME)).resolves.toBeUndefined()
	})
})

// A confirmed run is not widened to both halves, so its rerun carries no --no-confirm.
describe('wip_finish_stages — the metrics stage of a confirmed round 2', () => {
	it('names the --accept-metrics rerun without --no-confirm', async () => {
		vi.spyOn(metrics_totals, 'totals_check').mockResolvedValue({
			output: GROWN_OUTPUT,
			exit_code: 1,
			elapsed_ms: 0,
		})
		const stages = wip_finish_stages.stages_of(mode_of({ round: 2 }), vi.fn())
		const stop = await stages.find((each) => each.name === METRICS)?.hold?.(NAME)

		expect(stop?.next(NAME)).toContain(`\`${COMMAND} --accept-metrics '<why>' --round 2\``)
	})
})

// `--accept-metrics` records the growth in the same pass; only a failed record stops.
describe('wip_finish_stages — the metrics stage with --accept-metrics', () => {
	const REASON = 'the approved rule text'

	it('records the growth under the reason, naming wip:finish, and goes on', async () => {
		const refusal = vi.spyOn(metrics_totals, 'totals_refusal').mockResolvedValue(undefined)
		const stage = stage_of(mode_of({ accept_reason: REASON }), METRICS)

		await expect(stage.hold?.(NAME)).resolves.toBeUndefined()
		expect(refusal).toHaveBeenCalledWith(expect.any(String), REASON, 'wip:finish')
	})

	it('stops with the output of a record that failed', async () => {
		const failed = 'could not record'

		vi.spyOn(metrics_totals, 'totals_refusal').mockResolvedValue(failed)
		const print = vi.fn()
		const stage = stage_of(mode_of({ accept_reason: REASON }), METRICS, print)

		const stop = await stage.hold?.(NAME)

		expect(print).toHaveBeenCalledWith(failed)
		expect(stop?.notice).toBe('--accept-metrics could not record the growth')
		expect(stop?.next(NAME)).toMatch(
			/^fix what `josh metrics --accept` answered above, then rerun /u,
		)
	})

	it('keeps the reason in a first-half rerun', () => {
		const next = stage_of(mode_of({ accept_reason: REASON }), CHECK_RELATED).next(NAME)

		expect(next).toContain(`\`${COMMAND} --no-confirm --accept-metrics '${REASON}'\``)
	})

	it('single-quotes the reason, so a backtick, `$` or quote in it stays literal in the shell', () => {
		const reason = "the `josh` rule's $HOME"
		const next = stage_of(mode_of({ accept_reason: reason }), CHECK_RELATED).next(NAME)

		expect(next).toContain(String.raw`--accept-metrics 'the ${'`'}josh${'`'} rule'\''s $HOME'`)
	})
})

// The lane limit goes in the report: an invalid `JOSH_LANE_LIMIT` (exit 1) never stops the finish.
describe('wip_finish_stages — the lane:limit stage', () => {
	it.each([0, 1])('relays the output and goes on when lane:limit exits %i', async (exit_code) => {
		const output = 'josh lane:limit: JOSH_LANE_LIMIT is not a positive integer'
		const run = vi
			.spyOn(buffered_process, 'run_buffered_process')
			.mockResolvedValue({ output, exit_code, elapsed_ms: 0 })
		const print = vi.fn()
		const stage = stage_of(mode_of({ is_after_go: true }), LANE_LIMIT, print)

		await expect(stage.hold?.(NAME)).resolves.toBeUndefined()
		expect(stage.argv).toStrictEqual([])
		expect(run.mock.calls[0]?.[0]).toStrictEqual(['josh', LANE_LIMIT])
		expect(print).toHaveBeenCalledWith(output)
	})
})
