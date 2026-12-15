#!/usr/bin/env tsx
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { cli_entry } from '#scripts/lib/cli-entry'
import { review_attest } from '#scripts/review/review-attest'
import { review_brief_cli } from '#scripts/review/review-brief-cli'
import { review_level_here } from '#scripts/review/review-level-here'
import { review_stamps } from '#scripts/review/review-stamps'
import { run_step_section } from '#scripts/run/step/run-step-section'
import { test_pinned_record, type PinnedSummary } from '#scripts/test/test-pinned-record'
import { run_review, type GateState, type ReviewTiming } from './run-review'
import { run_review_briefs, type BriefPlan } from './run-review-briefs'
import { run_review_early_push } from './run-review-early-push'
import { run_review_join_read, type JoinVerdict } from './run-review-join-read'
import { run_review_join_ready } from './run-review-join-ready'
import { run_review_open_args, type OpenArguments } from './run-review-open-args'
import { run_review_open_refusal } from './run-review-open-refusal'
import { run_review_pinned_accepted } from './run-review-pinned-accepted'
import { run_review_pinned_join } from './run-review-pinned-join'
import { run_review_pinned_steps } from './run-review-pinned-steps'
import { run_review_steps } from './run-review-steps'

// `josh run:review` — one call that runs `josh gate` and, once it is green, writes the `/code-review`
// brief to a file, printing its path, so round 1 reads the tree the gate passed (joshuafolkken/kit#5938).
// It composes `josh gate` and `josh review:brief` and changes neither: the gate is the same command
// spawned detached, and the brief is `review:brief` run unchanged, so the nonce/checkout contract
// `review:attest --check` enforces is minted exactly as a standalone brief mints it.
//
// `josh test:pinned` runs in the background beside the pair, and the join stops on an unpinned change;
// under `--unpinned-ok "<reason>"` it runs there too and the join carries on (`run-review-pinned.ts`).
//
// **The default mode opens the pair; `--join` closes it.** The child runs the default, reads the brief
// path off stdout, launches the review subagent, and — once it returns — runs `--join`, which waits for the
// gate and the check to finish, records the overlap, and exits non-zero if the gate came back red or
// the check found an unpinned change. That exit code is
// what makes "a red gate is not adopted over" a mechanical guarantee rather than an ordering
// (`run-review.ts` → `adopt_verdict`).
//
// **Where the interaction review is due and not yet recorded, its brief follows code's**
// (joshuafolkken/kit#4802), so the child's round 1 reviews both and `josh ship` reuses both rather than
// running the interaction pass alone after it. `--code-only` is the ship's own open, which mints the
// interaction brief itself.
//
// **`--pinned` reads the check alone** (joshuafolkken/kit#4834): `josh review:record` (or a lane child's
// `josh check:related` before its round is recorded, joshuafolkken/kit#4948) starts it again on a tree a round-1 fix
// moved, after the join has closed the pair, and reads its answer without joining a gate that already
// settled. The ship's pre-detach reads that answer anyway, so a lane need not
// (joshuafolkken/kit#4895), and a lane child's `--pinned` returns at once except for a ship's remaining
// foreground (joshuafolkken/kit#5293). **`--join --fixing` waits no grace on the check**: round 1's fixes will move
// its tree. **A lane child's open commits first and `--push` pushes at the green gate**
// (`run-review-early-push.ts`).

const JOIN_FLAG = '--join'
const FIXING_FLAG = '--fixing'
const PINNED_FLAG = '--pinned'
const CHUNK_FLAG = '--chunk'
const LANE_PINNED_NOTE =
	"Lane child — not waiting on test:pinned; the ship's pre-detach joins this check."
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const USAGE =
	'Usage: josh run:review [--code-only] [--unpinned-ok "<reason>"] [--accept-metrics "<reason>"] | --join [--fixing] [--chunk] | --pinned | --push'
const { CODE, INTERACTION } = review_attest.REVIEW_SLOT

function now_iso(): string {
	return new Date().toISOString()
}

// The join exits 0 only on a green gate. `--join` is run before the review verdict is acted on, so a
// non-zero exit here is what stops a run adopting a review over a red gate. A gate that passed on a tree
// that has since moved exits with its own code, so `josh ship` tells it from a red gate by the code
// rather than by a findings file the reviewer may have misnamed (joshuafolkken/kit#4774).
function join_exit_code(state: GateState): number {
	if (state === run_review.GATE_MOVED) return run_review.MOVED_EXIT_CODE

	return run_review.adopt_verdict(state === run_review.GATE_GREEN) === run_review.ADOPT
		? SUCCESS_EXIT_CODE
		: FAILURE_EXIT_CODE
}

const JOIN_HINT =
	'Gate green. Launch the /code-review subagent as the `reviewer` agent type (`kit:reviewer` in a consumer), with the prompt printed under its brief file, verbatim; when it returns, run `pnpm josh run:review --join` to join the gate and test:pinned and check their verdicts before committing.'

const INTERACTION_HINT =
	'Two brief files above: launch one `reviewer` per brief side by side, each with its own printed prompt, and once both are attested record the interaction pass the reviewer wrote with `pnpm josh review:submit --interaction` by `pnpm josh review:record --from-slot --interaction --issue <N>` beside round 1.'

const CARRIED_HINT =
	'Gate green. The code review was carried in from the wip branch and still stands, so no code brief was opened: do not run `josh review:brief` or launch /code-review for it. Run `pnpm josh run:review --join`.'

const CARRIED_INTERACTION_HINT =
	'Only the interaction review is due: launch one `reviewer` with the prompt printed under its brief file, verbatim, and once it is attested record it with `pnpm josh review:record --from-slot --interaction --issue <N>`.'

const LOW_HINT = `${review_level_here.LOW_LINE} — no reviewer to launch. Gate green; run \`pnpm josh run:review --join\` to join the gate and test:pinned before committing.`

function join_hint({ is_low, slots }: BriefPlan): string {
	if (is_low) return LOW_HINT
	const [hint, interaction] = slots.includes(CODE)
		? [JOIN_HINT, INTERACTION_HINT]
		: [CARRIED_HINT, CARRIED_INTERACTION_HINT]

	return slots.includes(INTERACTION) ? `${hint}\n${interaction}` : hint
}

// The early push waits on the gate this pair launched, so it follows a written brief alone.
function follow_brief(plan: BriefPlan, is_early_push: boolean): void {
	process.stderr.write(`${join_hint(plan)}\n`)
	if (is_early_push) run_review_early_push.launch(plan.slots.length)
}

const GREEN_NOTE = 'Gate green — the review verdict may be adopted.'
const RED_NOTE =
	'Gate RED — the review verdict is blocked; fix the gate and re-run it before committing.'
const MOVED_NOTE =
	'Gate passed on an earlier tree — the tree moved after it (a review fix in place); re-run the gate on this tree before committing.'
const STILL_RUNNING_NOTE =
	'Gate still running at the open’s wait cap — no brief written; re-run `pnpm josh run:review` (in a chain, `pnpm josh run:chain <N> --from run:review`), which waits on the same gate.'
const JOIN_PENDING_NOTE =
	'pending — the gate is still running at the join’s wait cap, which ends before the prompt cache expires; re-run the same command (in a chain, the same `pnpm josh run:chain <N> --join …`), which joins the same gate.'

// A moved tree's gate passed, so its log is no failure to show.
function settled_note(state: GateState): string | undefined {
	if (state === run_review.GATE_GREEN) return GREEN_NOTE
	if (state === run_review.GATE_MOVED) return MOVED_NOTE

	return undefined
}

function report_gate(state: GateState): void {
	const settled = settled_note(state)

	if (settled !== undefined) {
		process.stdout.write(`${settled}\n`)

		return
	}

	const log = run_review_steps.read_gate_log()

	if (log !== undefined) process.stdout.write(`${log}\n`)
	process.stdout.write(`${RED_NOTE}\n`)
}

// **Round 1 reads the tree the gate passed** (joshuafolkken/kit#5938): the brief, and the round-1
// snapshot `josh review:round2` measures its fix delta from, follow a green gate, so a gate fix never
// moves the diff round 1 read into round 2. A red gate writes no brief; its log and note are the stop.
// A gate still running at the open's cap is no red one, so it stops with its own note.
async function is_gate_green(): Promise<boolean> {
	const state = await run_review_steps.wait_for_gate_finish(run_review_steps.MAX_OPEN_WAIT_MS)

	if (state === run_review.GATE_GREEN) return true
	if (state === run_review.GATE_RUNNING) process.stdout.write(`${STILL_RUNNING_NOTE}\n`)
	else report_gate(state)

	return false
}

// The moment the gate started, once it is green; `undefined` where it could not start or was not.
async function passed_gate_start(): Promise<string | undefined> {
	const gate_started_at = now_iso()
	const launch = run_review_steps.launch_gate()

	if (launch.kind === 'failed') {
		process.stderr.write(`the background gate could not be started: ${launch.note}\n`)

		return undefined
	}

	await run_review_steps.mark_gate_starting()

	return (await is_gate_green()) ? gate_started_at : undefined
}

async function start_pair(plan: BriefPlan, is_early_push: boolean): Promise<number> {
	const gate_started_at = await passed_gate_start()

	if (gate_started_at === undefined) return FAILURE_EXIT_CODE
	run_review_steps.write_timing_start({ gate_started_at, review_started_at: now_iso() })
	const code = await run_review_briefs.open_briefs(plan)

	// The hint follows a written brief and nothing else: a brief that refused (a tree the scoped pair
	// has not been green on) exits non-zero, and a "gate running, launch the review" line under that
	// refusal would send the child to review a tree there is no brief for.
	if (code === SUCCESS_EXIT_CODE) follow_brief(plan, is_early_push)

	return code
}

// `josh test:pinned` on this tree in place of the last one, or the one `josh run:cut` already started on
// it (`run-review-pinned-join.ts` → `launch_kept`); its reason is recorded for the branch, so the ship
// carries it (`run-review-pinned-accepted.ts` → `keep_reason`).
async function launch_pinned(reason: string | undefined): Promise<void> {
	const launched = await run_review_pinned_join.launch_kept(PROJECT_ROOT, reason)

	if (launched?.kind === 'failed') {
		process.stderr.write(test_pinned_record.not_run_summary(new Error(launched.note)).text)
	}

	if (reason !== undefined) await run_review_pinned_accepted.keep_reason(reason)
}

// `josh test:pinned` runs in the background beside the pair, `--unpinned-ok` or not, so the pair never
// waits on it (joshuafolkken/kit#4793); the join judges its answer by the reason it was launched with.
// A check that could not be launched fails open, as one that could not run does. A tree the scoped
// pair has not been green on is refused before either is launched, so a refused start leaves nothing
// running (joshuafolkken/kit#4828).
async function run_start(plan: BriefPlan, reason?: string): Promise<number> {
	const refusal = await review_brief_cli.scoped_refusal()

	if (refusal !== undefined) return review_brief_cli.report_error(refusal)
	const is_early_push = await run_review_early_push.prepare(plan)

	await launch_pinned(reason)
	run_review_join_read.mark_due()

	return await start_pair(plan, is_early_push)
}

// The background check's answer, on stderr beside the other run notes. The join waits as the end of
// the pair; `--pinned` waits for a check started moments before (`run_review_pinned_steps.wait_alone`).
async function show_pinned(read: Promise<JoinVerdict | undefined>): Promise<boolean> {
	const joined = await read

	if (joined === undefined) return false
	process.stderr.write(joined.text)

	return joined.is_stop
}

// The gate's own green stamp carries the moment it finished; a red gate leaves none, so the join's own
// clock is the end there — the review overlapped a gate that ran up to this point either way.
function gate_ended_at(is_green: boolean): string {
	if (!is_green) return now_iso()

	return review_stamps.gate_stamp.read()?.taken_at ?? now_iso()
}

function report_timing(timing: ReviewTiming | undefined): void {
	if (timing === undefined) return

	process.stdout.write(`${run_review.format_timing(timing)}\n`)
}

// A gate still running at the join's wait cap is neither green nor red: nothing is timed, judged or
// read, so the join stays due and the same command joins it again (joshuafolkken/kit#8309).
function join_pending(): number {
	process.stdout.write(`${JOIN_PENDING_NOTE}\n`)

	return run_review.PENDING_EXIT_CODE
}

async function run_join(is_fixing = false, is_chunked = false): Promise<number> {
	const ready = await run_review_join_ready.read(is_fixing)
	const state = await run_review_join_ready.gate_state(ready, is_chunked)

	if (state === run_review.GATE_RUNNING) return join_pending()
	const timing = run_review_steps.complete_timing({
		gate_ended_at: gate_ended_at(settled_note(state) !== undefined),
		review_ended_at: now_iso(),
	})

	report_gate(state)
	report_timing(timing)

	// An unpinned change stops the round whatever the gate answered; a tree a fix moved is checked again.
	const is_unpinned = await show_pinned(run_review_join_ready.verdict(ready, is_fixing))

	await run_review_join_ready.show_unplanned(ready)

	return is_unpinned ? run_review.UNPINNED_EXIT_CODE : join_exit_code(state)
}

// `--join --fixing`: round 1 has fixes to make, so the join waits no grace on test:pinned
// (joshuafolkken/kit#4895).
async function run_join_fixing(): Promise<number> {
	return await run_join(true)
}

// `--chunk`: the session's foreground join, which `run:chain` runs, waits within the prompt cache's
// life; the ship's own join waits the gate out (joshuafolkken/kit#8309).
async function run_join_chunked(): Promise<number> {
	return await run_join(false, true)
}

async function run_join_fixing_chunked(): Promise<number> {
	return await run_join(true, true)
}

const REUSED_NOTE =
	'Judged the finished test:pinned answer on this tree and its green gate with the reason; nothing ran again — go on as after a join that passed.'
const RECHECK_NOTE =
	'The finished test:pinned answer stopped at its first unpinned place, so the reason launched the check of the whole change under it; the gate and the pair did not run again — go on as after a join that passed (`pnpm josh ship --review` reads its answer).'

// The answer the join stopped on: unpinned places, judged with no reason. A clear answer, or one
// launched under a reason, stopped nothing, so a reopen there is a new round that needs its brief.
function is_stopped_answer(summary: PinnedSummary): boolean {
	return summary.unpinned.length > 0 && run_review_pinned_steps.launched_reason() === undefined
}

// An answer cut at its first unpinned hunk (joshuafolkken/kit#5153) is not every place, so the reason
// launches the whole check under it on this tree, and the pair, green on it already, does not run again.
async function recheck_whole(reason: string): Promise<number> {
	await launch_pinned(reason)
	process.stderr.write(`${RECHECK_NOTE}\n`)

	return SUCCESS_EXIT_CODE
}

// The finished check's stopped answer on this tree, when the pair's gate is green on it too.
async function finished_pair(): Promise<PinnedSummary | undefined> {
	const summary = await run_review_pinned_join.finished_on_tree()
	if (summary === undefined || !is_stopped_answer(summary)) return undefined

	return (await run_review_steps.read_gate_state()) === run_review.GATE_GREEN ? summary : undefined
}

// `--unpinned-ok` given after the join stopped, on the tree it stopped on, judges the finished check
// with the reason and re-runs neither it nor the pair (joshuafolkken/kit#4920). `undefined` where the
// tree moved, no answer was left, the answer stopped nothing or the gate is not green: the open runs as
// before. The ship's own `--code-only` open needs the brief, so it never takes this path.
async function accept_finished(
	is_code_only: boolean,
	reason: string | undefined,
): Promise<number | undefined> {
	if (reason === undefined || is_code_only) return undefined
	const summary = await finished_pair()
	if (summary === undefined) return undefined
	if (summary.is_cut === true) return await recheck_whole(reason)

	run_review_pinned_steps.carry_reason(reason)
	const verdict = await run_review_pinned_accepted.judge(summary, reason)

	process.stderr.write(`${verdict.text}${REUSED_NOTE}\n`)

	return SUCCESS_EXIT_CODE
}

function refuse(stop: { text: string; code: number }): number {
	process.stderr.write(`${stop.text}\n`)

	return stop.code
}

async function open_accepted(is_code_only: boolean, open: OpenArguments): Promise<number> {
	const reason = open.unpinned_ok
	const accepted = await accept_finished(is_code_only, reason)

	if (accepted !== undefined) return accepted
	const stop = await run_review_open_refusal.refusal(is_code_only, open.accept_metrics)

	if (stop !== undefined) return refuse(stop)
	const is_low = !is_code_only && (await review_level_here.is_low())
	const slots = is_low ? [] : await run_review_briefs.brief_slots(is_code_only)

	return await run_start({ is_code_only, is_low, slots }, reason)
}

// The open's arguments after `--code-only` (`run-review-open-args.ts`). The governing section
// prints once they are accepted, so a refused argv prints its usage line alone; the ship's own
// `--code-only` open prints nothing, since the ship printed the section it runs under.
async function run_open(is_code_only: boolean, argv: ReadonlyArray<string>): Promise<number> {
	const open = run_review_open_args.parse(argv)

	if (open === undefined) return refuse({ text: USAGE, code: FAILURE_EXIT_CODE })
	const printed = is_code_only ? SUCCESS_EXIT_CODE : run_step_section.print_once('run:review')

	return printed === SUCCESS_EXIT_CODE ? await open_accepted(is_code_only, open) : printed
}

async function run_pinned(): Promise<number> {
	if (lane_child_marker.is_child_of(process.cwd()) && !run_review_pinned_steps.is_remaining()) {
		process.stdout.write(`${LANE_PINNED_NOTE}\n`)

		return SUCCESS_EXIT_CODE
	}

	const is_unpinned = await show_pinned(run_review_join_read.read_remaining())

	return is_unpinned ? run_review.UNPINNED_EXIT_CODE : SUCCESS_EXIT_CODE
}

// The modes a whole argv selects; a `Map`, so no prototype key reads as a mode.
const LONE_MODES: ReadonlyMap<string, () => Promise<number>> = new Map([
	[JOIN_FLAG, run_join],
	[`${JOIN_FLAG} ${FIXING_FLAG}`, run_join_fixing],
	[`${JOIN_FLAG} ${CHUNK_FLAG}`, run_join_chunked],
	[`${JOIN_FLAG} ${FIXING_FLAG} ${CHUNK_FLAG}`, run_join_fixing_chunked],
	[PINNED_FLAG, run_pinned],
])

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const lone = LONE_MODES.get(argv.join(' '))

	if (lone !== undefined) return await lone()
	if (argv[0] === run_review_early_push.PUSH_FLAG) return await run_review_early_push.push(argv[1])
	const is_code_only = argv[0] === run_review.CODE_ONLY_FLAG

	return await run_open(is_code_only, argv.slice(is_code_only ? 1 : 0))
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const run_review_cli = {
	INTERACTION_HINT,
	JOIN_HINT,
	join_exit_code,
	run,
}

if (cli_entry.is_main(import.meta.url)) await main(cli_entry.command_arguments())

export { run_review_cli }
