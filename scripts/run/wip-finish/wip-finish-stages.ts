import { metrics_totals } from '#scripts/gate/metrics-totals'
import { whole_tree_reuse } from '#scripts/gate/whole-tree-reuse'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { buffered_process } from '#scripts/lib/buffered-process'
import { shell_quote } from '#scripts/lib/shell-quote'
import { review_prompt_level } from '#scripts/review/review-prompt-level'
import { review_round } from '#scripts/review/review-round'
import type { ChainStage, HoldStop } from '#scripts/run/review/run-chain'
import { wip_verdict_interaction } from '#scripts/run/wip-verdict/wip-verdict-interaction'

// The stages of `josh wip:finish <name>` (`docs/how-to/land-a-wip-branch.md` → "Hand the branch to a
// run"), run by `run:chain`'s runner so a finish is one call, not one round trip per step. The owner's
// go splits them: the first half, which opens on taking main in, ends at the report; `--after-go` runs
// the rest. Merging another `wip/<name>`, the refactor and the review itself stay with the producer —
// they are judgments, not commands.

const COMMAND = 'pnpm josh wip:finish'
const MAIN_MERGE = 'main:merge'
const AFTER_GO = '--after-go'
const NO_CONFIRM = '--no-confirm'
const ROUND = '--round'
const ACCEPT_METRICS = '--accept-metrics'
const CHECK_RELATED = 'check:related'
const CHECKPOINT = 'git:checkpoint'
const LANE_LIMIT = 'lane:limit'
const SELFCHECK = 'review:selfcheck'
const BRIEF = 'review:brief'

type Print = (text: string) => void

interface FinishMode {
	name: string
	is_after_go: boolean
	// The review round `--round` named, 1 by default.
	round: number
	// The owner said no confirmation is needed: both halves in one run.
	is_unconfirmed: boolean
	// `--accept-metrics <why>`: a grown total is recorded under this reason instead of stopping.
	accept_reason?: string | undefined
}

function round_flags(mode: FinishMode): ReadonlyArray<string> {
	return mode.round > 1 ? [ROUND, String(mode.round)] : []
}

// Single-quoted, so a backtick or `$` in the reason stays literal when the printed rerun is pasted.
function accept_flags(mode: FinishMode): ReadonlyArray<string> {
	return mode.accept_reason === undefined
		? []
		: [ACCEPT_METRICS, shell_quote.single_quoted(mode.accept_reason)]
}

// A first-half rerun keeps `--no-confirm` and `--accept-metrics`, so a stop in an unconfirmed run
// resumes both halves and a recorded reason is not asked for again.
function half_flags(mode: FinishMode, is_after_go: boolean): ReadonlyArray<string> {
	if (is_after_go) return [AFTER_GO]

	return [...(mode.is_unconfirmed ? [NO_CONFIRM] : []), ...accept_flags(mode)]
}

function invocation(mode: FinishMode, is_after_go: boolean): string {
	const half = half_flags(mode, is_after_go)

	return [COMMAND, mode.name, ...half, ...round_flags(mode)].join(' ')
}

// The rerun of the half the run is in, with the round it was given.
function rerun(mode: FinishMode, is_after_go: boolean = mode.is_after_go): string {
	return `then rerun \`${invocation(mode, is_after_go)}\``
}

// `metrics_totals.totals_check` is the judgment `run:review` and the gate's metrics check make; its
// output is printed when a total grew.
async function has_grown(print: Print): Promise<boolean> {
	const result = await metrics_totals.totals_check(PROJECT_ROOT)

	if (result === undefined || !buffered_process.is_process_failed(result)) return false
	print(result.output.trim())

	return true
}

// `--accept-metrics`: `run:chain`'s own recording (`metrics_totals.totals_refusal`); the checkpoint
// stage after it commits the record. Only a failed record stops.
async function is_accept_refused(reason: string, print: Print): Promise<boolean> {
	const refusal = await metrics_totals.totals_refusal(PROJECT_ROOT, reason, 'wip:finish')

	if (refusal === undefined) return false
	print(refusal)

	return true
}

function metrics_stop(mode: FinishMode): HoldStop {
	const accepted = invocation({ ...mode, accept_reason: '<why>' }, false)

	return {
		notice: 'a metrics total grew past its approval',
		next: () =>
			`remove what the refactor can and checkpoint; for the growth that stays, run \`${accepted}\` — it records the growth, the checkpoint stage commits it — and state the totals line and the reason in the report`,
	}
}

// A record `josh metrics --accept` refused: rerunning the same command fails the same way until what it
// answered (printed above) is fixed, so the stop names that first (joshuafolkken/kit#9796).
function record_failed_stop(mode: FinishMode): HoldStop {
	return {
		notice: '--accept-metrics could not record the growth',
		next: () => `fix what \`josh metrics --accept\` answered above, ${rerun(mode, false)}`,
	}
}

async function metrics_hold(mode: FinishMode, print: Print): Promise<HoldStop | undefined> {
	const { accept_reason } = mode

	if (accept_reason === undefined) return (await has_grown(print)) ? metrics_stop(mode) : undefined

	return (await is_accept_refused(accept_reason, print)) ? record_failed_stop(mode) : undefined
}

// The stage runs no command: its hold is the check.
function metrics_stage(mode: FinishMode, print: Print): ChainStage {
	return {
		name: 'metrics-totals',
		argv: [],
		next: metrics_stop(mode).next,
		hold: async () => await metrics_hold(mode, print),
	}
}

// `wip:verdict` records only on a branch that contains the latest main, so each first half takes it
// in with `main:merge` itself, which fetches, answers `current` when there is nothing to bring in and
// installs a lockfile it brings in. Its own refusal names `josh git -y`, which a producer may not run,
// so the next action here names the checkpoint, which also concludes a merge stopped on a conflict.
function main_merge_stage(mode: FinishMode): ChainStage {
	return {
		name: MAIN_MERGE,
		argv: [MAIN_MERGE],
		next: () =>
			`on a conflict, remove the markers and run \`pnpm josh ${CHECKPOINT} ${mode.name} "merge main"\`; on a refusal over staged or overlapping work, run \`pnpm josh ${CHECKPOINT} ${mode.name} "<what>"\`; ${rerun(mode)}`,
	}
}

// The dependencies are the producer's own install before this command can run; a lockfile the merge
// brings in, `main:merge` installs. The related checks are the prepaid records the gate and the brief
// refuse without, so they run here, after the merge and before the owner's go.
function before_go(mode: FinishMode, print: Print): ReadonlyArray<ChainStage> {
	return [
		main_merge_stage(mode),
		metrics_stage(mode, print),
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

// Report-only: its line, or its problem line for an invalid `JOSH_LANE_LIMIT`, goes in the report and
// its exit code never stops the finish — a rerun could not change it.
async function relay_lane_limit(print: Print): Promise<undefined> {
	const result = await buffered_process.run_buffered_process(['josh', LANE_LIMIT], {
		cwd: PROJECT_ROOT,
	})

	print(result.output.trim())

	return undefined
}

// The stage runs no command of the chain's: its hold relays the line and never stops.
function lane_limit_stage(mode: FinishMode, print: Print): ChainStage {
	return {
		name: LANE_LIMIT,
		argv: [],
		next: () => rerun(mode, true),
		hold: async () => {
			await relay_lane_limit(print)
		},
	}
}

function after_go(mode: FinishMode, print: Print): ReadonlyArray<ChainStage> {
	return [
		lane_limit_stage(mode, print),
		{
			name: 'gate',
			argv: ['gate', whole_tree_reuse.WHOLE_TREE_FLAG],
			next: () => `fix the red check and checkpoint, ${rerun(mode, false)}`,
		},
		{
			name: SELFCHECK,
			argv: [SELFCHECK],
			next: () =>
				`fix each hit and checkpoint, ${rerun(mode, false)}; a q2 false positive: dismiss it with \`review:selfcheck --dismiss <path>:<line>=<reason>\`, then rerun`,
		},
		{
			name: BRIEF,
			argv: brief_argv(mode),
			next: () => `settle what it refused, ${rerun(mode, true)}`,
		},
	]
}

function stages_of(mode: FinishMode, print: Print): ReadonlyArray<ChainStage> {
	if (mode.is_after_go) return after_go(mode, print)
	const first = before_go(mode, print)

	return mode.is_unconfirmed ? [...first, ...after_go(mode, print)] : first
}

// The review, its attest and the verdict are the main line's: the producer only hands the brief over.
const REVIEW_HANDOFF =
	'report this brief to the main line, which runs the review and sends its findings back'

// A review fix needs no second go: the next round runs both halves at once and the fix is reported
// after. The cap's round is the last: the verdict refuses a tree no attested review read, so its
// findings are not fixed.
function after_fix(mode: FinishMode): string {
	if (review_round.is_last(mode.round)) {
		return `this is the last round (${String(review_round.REVIEW_ROUND_CAP)}): fix none of its findings — record each in the verdict as \`"<disposition> <category>:<severity>:<file>"\`, a Low \`dropped\` or \`filed:#<N>\`, a factually wrong one \`false-positive\`; fixing a Medium or High needs the owner's call for a further review`
	}

	return `after a fix, checkpoint and at once run \`${COMMAND} ${mode.name} ${NO_CONFIRM} ${ROUND} ${String(mode.round + 1)}\`, reporting the fix after`
}

// The reviewer prompt opens with the launch's trigger line, so `cost:audit` classifies the run
// (joshuafolkken/kit#10045); the lead is `review_prompt_level.opening`'s, the same as `run:review`'s.
function prompt_note(mode: FinishMode): string {
	const trigger = mode.round > 1 ? 'round-2' : 'initial'
	const lead = review_prompt_level.opening('', trigger)

	return `; open the reviewer prompt with \`${lead}\` (keep its trailing space, which the trigger reader needs)`
}

// The code brief's selfcheck lists the interaction questions, so a due pass is named as its own brief.
function interaction_note(is_due: boolean): string {
	if (!is_due) return ''

	const lead = review_prompt_level.opening('', 'interaction')

	return `; the change also needs the interaction review, a separate brief this one does not cover, whose prompt opens with \`${lead}\`: ${wip_verdict_interaction.ROUTE}, before the verdict`
}

// Whether the run reaches the review brief: a bare first half ends at the report instead.
function reaches_brief(mode: FinishMode): boolean {
	return mode.is_unconfirmed || mode.is_after_go
}

// The step after a run that stopped nowhere.
function done_next(mode: FinishMode, is_interaction_due: boolean): string {
	if (!reaches_brief(mode)) {
		return `report the build and wait for the owner's go, then run \`${invocation(mode, true)}\``
	}

	return `${REVIEW_HANDOFF}${prompt_note(mode)}${interaction_note(is_interaction_due)}; ${after_fix(mode)}`
}

const wip_finish_stages = { done_next, reaches_brief, stages_of }

export { wip_finish_stages }
export type { FinishMode }
