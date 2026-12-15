import { metrics_totals } from '#scripts/gate/metrics-totals'
import { whole_tree_reuse } from '#scripts/gate/whole-tree-reuse'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { buffered_process, type BufferedProcessResult } from '#scripts/lib/buffered-process'
import type { ChainStage, HoldStop } from '#scripts/run/review/run-chain'

// The stages of `josh wip:finish <name>` (`docs/how-to/land-a-wip-branch.md` → "Hand the branch to a
// run"), run by `run:chain`'s runner so a finish is one call, not one round trip per step. The owner's
// go splits them: the first half ends at the report, `--after-go` runs the rest. Merging, the refactor
// and the review itself stay with the producer — they are judgments, not commands.

const COMMAND = 'pnpm josh wip:finish'
const AFTER_GO = '--after-go'
const ROUND = '--round'
const SECOND_ROUND = '2'
const INSTALL_ARGV: ReadonlyArray<string> = ['install', '--frozen-lockfile']
const CHECK_RELATED = 'check:related'
const CHECKPOINT = 'git:checkpoint'
const LANE_LIMIT = 'lane:limit'
const SELFCHECK = 'review:selfcheck'
const BRIEF = 'review:brief'

type Print = (text: string) => void

interface FinishMode {
	name: string
	is_after_go: boolean
	is_second_round: boolean
}

function round_flags(mode: FinishMode): ReadonlyArray<string> {
	return mode.is_second_round ? [ROUND, SECOND_ROUND] : []
}

function invocation(mode: FinishMode, is_after_go: boolean): string {
	const half = is_after_go ? [AFTER_GO] : []

	return [COMMAND, mode.name, ...half, ...round_flags(mode)].join(' ')
}

// The rerun of the half the run is in, with the round it was given.
function rerun(mode: FinishMode, is_after_go: boolean = mode.is_after_go): string {
	return `then rerun \`${invocation(mode, is_after_go)}\``
}

// A failed process's output printed; `true` when it failed.
function printed_failure(result: BufferedProcessResult | undefined, print: Print): boolean {
	if (result === undefined || !buffered_process.is_process_failed(result)) return false
	print(result.output.trim())

	return true
}

// A stage that runs no command: `is_stopped` is its check, a stop on `true` with `notice` and `next`.
function held_stage(name: string, is_stopped: () => Promise<boolean>, stop: HoldStop): ChainStage {
	return {
		name,
		argv: [],
		next: stop.next,
		hold: async () => ((await is_stopped()) ? stop : undefined),
	}
}

// The install, and `metrics_totals.totals_check` — the judgment `run:review` and the gate's metrics
// check make.
function held_stages(mode: FinishMode, print: Print): ReadonlyArray<ChainStage> {
	return [
		held_stage(
			'install',
			async () =>
				printed_failure(
					await buffered_process.run_buffered_process(INSTALL_ARGV, { cwd: PROJECT_ROOT }),
					print,
				),
			{
				notice: `pnpm ${INSTALL_ARGV.join(' ')} failed`,
				next: () => `settle the install failure in the branch's lockfile, ${rerun(mode)}`,
			},
		),
		held_stage(
			'metrics-totals',
			async () => printed_failure(await metrics_totals.totals_check(PROJECT_ROOT), print),
			{
				notice: 'a metrics total grew past its approval',
				next: () =>
					`remove what the refactor can; for the growth that stays, checkpoint, run \`pnpm josh metrics --accept --reason "<why>"\`, checkpoint its record and state the totals line and the reason in the report, ${rerun(mode)}`,
			},
		),
	]
}

// The related checks are the prepaid records the gate and the brief refuse without, so they run here,
// before the owner's go.
function before_go(mode: FinishMode, print: Print): ReadonlyArray<ChainStage> {
	return [
		...held_stages(mode, print),
		{ name: CHECK_RELATED, argv: [CHECK_RELATED], next: () => `fix the red check, ${rerun(mode)}` },
		{
			name: CHECKPOINT,
			argv: [CHECKPOINT, mode.name, 'finish: related checks green'],
			next: () =>
				`resolve what the checkpoint names (conflicted files, or \`wip/${mode.name}\` moved), ${rerun(mode)}`,
		},
	]
}

function brief_argv(mode: FinishMode): ReadonlyArray<string> {
	return [BRIEF, ...round_flags(mode)]
}

function after_go(mode: FinishMode): ReadonlyArray<ChainStage> {
	return [
		{ name: LANE_LIMIT, argv: [LANE_LIMIT], next: () => rerun(mode, true) },
		{
			name: 'gate',
			argv: ['gate', whole_tree_reuse.WHOLE_TREE_FLAG],
			next: () => `fix the red check and checkpoint, ${rerun(mode, false)}`,
		},
		{
			name: SELFCHECK,
			argv: [SELFCHECK],
			next: () =>
				`fix each hit and checkpoint, ${rerun(mode, false)}; a false positive that cannot pass goes in the finish report`,
		},
		{
			name: BRIEF,
			argv: brief_argv(mode),
			next: () => `settle what it refused, ${rerun(mode, true)}`,
		},
	]
}

// `is_unconfirmed` — the owner said no confirmation is needed: both halves in one run.
function stages_of(
	mode: FinishMode,
	is_unconfirmed: boolean,
	print: Print,
): ReadonlyArray<ChainStage> {
	if (mode.is_after_go) return after_go(mode)
	const first = before_go(mode, print)

	return is_unconfirmed ? [...first, ...after_go(mode)] : first
}

// The step after a run that stopped nowhere.
function done_next(mode: FinishMode, is_unconfirmed: boolean): string {
	if (!is_unconfirmed && !mode.is_after_go) {
		return `report the build and wait for the owner's go, then run \`${invocation(mode, true)}\``
	}

	const rounds = mode.is_second_round ? SECOND_ROUND : '1'

	return `run the review on that brief and \`pnpm josh review:attest\`; after a fix, checkpoint, report it and on the owner's go run \`${COMMAND} ${mode.name} ${ROUND} ${SECOND_ROUND}\`; else \`pnpm josh wip:verdict --record ${mode.name} --rounds ${rounds}\``
}

const wip_finish_stages = { done_next, stages_of }

export { wip_finish_stages }
export type { FinishMode }
