#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { issue_watch } from '#scripts/issue/issue-watch'
import { session_cite } from '#scripts/issue/session-cite'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { lane_plan_check } from '#scripts/lane/lane-plan-check'
import { run_cut_report } from '#scripts/run/cut/run-cut-report'
import { run_halfrun_resume } from '#scripts/run/entry/run-halfrun-resume'
import { run_prrun_resume } from '#scripts/run/entry/run-prrun-resume'
import { run_event_plan } from '#scripts/run/event/run-event-plan'
import { run_hold_cli } from '#scripts/run/hold/run-hold-cli'
import { run_label } from '#scripts/run/label/run-label'
import { run_next } from '#scripts/run/next/run-next'
import type { PrepParts } from '#scripts/run/prep/run-prep'
import { run_prep_cli } from '#scripts/run/prep/run-prep-cli'
import {
	run_stage,
	type StageCommand,
	type StageDecision,
	type StageState,
} from '#scripts/run/stage/run-stage'
import { run_stage_read, type StageRead } from '#scripts/run/stage/run-stage-read'
import { run_step } from '#scripts/run/step/run-step'
import { run_step_progress } from '#scripts/run/step/run-step-progress'
import { run_step_section } from '#scripts/run/step/run-step-section'
import { run_entry, type EntryParts } from './run-entry'
import { run_entry_adopt_branch } from './run-entry-adopt-branch'
import { run_entry_children, type EntryRequest, type Resume } from './run-entry-children'
import { run_entry_dispatch } from './run-entry-dispatch'
import { run_entry_handoff_root } from './run-entry-handoff-root'
import { run_entry_lane_plan } from './run-entry-lane-plan'
import { run_entry_spill } from './run-entry-spill'
import { run_entry_stop, type StopNotice } from './run-entry-stop'
import type { EntryStop } from './run-entry-sync'
import { run_entry_trust, type TrustStop } from './run-entry-trust'

// `josh run:entry <N>` — one call for the fixed entry sequence a lane opens on. Rather than a round
// trip each on `run:hold`, `cost --cut`, `run:prep` and `run:step`, re-billing a lane's full context
// each time, this runs all four internally and prints one composite report, the same way
// `backlog:offer` folds `backlog:next` → `backlog:budget` and `run:prep` folds three reads.
//
// **The stops short-circuit.** A `busy` / `unknown` hold and an `over` budget both end the run, so the
// composite reports them without reading the issue — the gate `fullrun.md` steps 1 and 3 stop on stays a
// gate, decided from the token rather than a sentence. `cost --cut` is skipped in a dispatched lane
// child, where the parent owns the budget question — the same lane-aware skip `run:prep` makes for
// `latest`.

const ARGV_OFFSET = 2
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const USAGE = 'Usage: josh run:entry <issue-number> [--to kickoff|halfrun|prrun|fullrun] [--adopt]'
const TO_FLAG = '--to'
// The flag and its command.
const TO_ARGUMENT_COUNT = 2
const { ADOPT_FLAG, STEP, ask_resume, check_cost, claim_hold, timed } = run_entry_children

const HOLD_STOP_NOTE =
	'(tree not held — see the reason above; clean up and retry, or release with `pnpm josh run:release`)'
const COST_STOP_NOTE = '(session budget spent — see the figure above; resume in a fresh session)'
const YIELD_NOTE =
	'(lane given back at the entry — see the overlap above; end the session now, with no edit)'
const { BUDGET_REASON, HOLD_REASON } = run_entry_stop
const COST_STOP: EntryStop = { report: COST_STOP_NOTE, notice: { reason: BUDGET_REASON } }
const HALFRUN_RESUME_TOKEN = 'halfrun'

// Exactly one issue number, or the call is refused — `run:entry` opens one run, and a second number
// would claim and read a second issue a caller reads as this one's.
function parse_number(argv: ReadonlyArray<string>): string | undefined {
	const [first] = argv

	if (
		first === undefined ||
		argv.length !== 1 ||
		!issue_number_shape.ISSUE_NUMBER_PATTERN.test(first)
	) {
		return undefined
	}

	return first
}

// `--to <command>` names how far the run goes; absent, it is `fullrun`.
// Anything else is refused.
function parse_command(rest: ReadonlyArray<string>): StageCommand | undefined {
	if (rest.length === 0) return run_stage.DEFAULT_COMMAND

	const [flag, value] = rest

	if (flag !== TO_FLAG || rest.length !== TO_ARGUMENT_COUNT) return undefined

	return run_stage.to_command(value)
}

// `--adopt` may stand before or after `--to <command>`, once — never with `kickoff`, which claims
// nothing, so the adopt would be dropped silently.
function adopt_flag(rest: ReadonlyArray<string>, command: StageCommand): boolean | undefined {
	const count = rest.filter((argument) => argument === ADOPT_FLAG).length

	if (count > 1 || (count === 1 && command === run_stage.KICKOFF)) return undefined

	return count === 1
}

function parse_request(argv: ReadonlyArray<string>): EntryRequest | undefined {
	const issue_number = parse_number(argv.slice(0, 1))
	const rest = argv.slice(1)
	const command = parse_command(rest.filter((argument) => argument !== ADOPT_FLAG))

	if (issue_number === undefined || command === undefined) return undefined

	const is_adopt = adopt_flag(rest, command)

	return is_adopt === undefined ? undefined : { issue_number, command, is_adopt }
}

interface Reads {
	prep: PrepParts
	verdict: string
	trust_stop: TrustStop | undefined
}

// The issue reads and the pre-implementation verdict, from the one gather `run:prep` and `run:next`
// already share rather than a second copy — the report is `run:prep`'s
// formatter, the verdict is `run:step`'s `pre_verdict` over the same parts.
async function gather_reads(issue_number: string): Promise<Reads> {
	const reads = await timed(STEP.PREP, async () => await run_prep_cli.gather(issue_number))
	const prep = run_prep_cli.to_parts(issue_number, reads)
	const verdict = run_step.pre_verdict(run_next.to_input(prep))
	const trust_stop = run_entry_trust.stop_of(reads.content, reads.state, issue_number)

	return { prep, verdict, trust_stop }
}

function entry_text(parts: EntryParts): string {
	return session_cite.text(run_entry.format_report(parts))
}

function emit(parts: EntryParts): number {
	console.info(entry_text(parts))

	return run_entry.exit_code(parts)
}

// The bundle emitted as it fits the Bash result, measured on the composite `emit` prints.
function emit_fitted(entry: Omit<EntryParts, 'report'>, prep: PrepParts): number {
	const report = run_entry_spill.fit(prep, (text) => entry_text({ ...entry, report: text }))

	return emit({ ...entry, report })
}

// The summary of a run that stopped without a report — before it read the issue, or after reading an
// issue it will not run: the token that stopped it, no verdict, and the note that stands in for the
// report body.
function stop_report(issue_number: string, hold: string, cost: string, report: string): number {
	return emit({ issue_number, hold, cost, verdict: run_entry.NO_VERDICT, report })
}

// A stop this command decided carries its own chores: the `confirmation`
// Telegram always, and the release where this call claimed the hold — `run_entry_stop` says why.
interface StopCall extends Omit<StopNotice, 'issue_number' | 'command'> {
	parts: Pick<EntryParts, 'issue_number' | 'hold' | 'cost' | 'report'>
	command: StageCommand
}

async function stop_run({ parts, command, ...notice }: StopCall): Promise<number> {
	const code = stop_report(parts.issue_number, parts.hold, parts.cost, parts.report)

	await run_entry_stop.stop({ issue_number: parts.issue_number, command, ...notice })

	return code
}

// **An untrusted author's issue stops after the reads, not before the claim** — the trust is decided
// by the read `run:prep` already makes, so the gate adds no call; the hold this call claimed is
// released. It exits non-zero though the hold and the budget both allowed the run. A trust read that
// failed stops here too, under its own reason (`run-entry-trust.ts`).
async function stop_untrusted(
	{ issue_number, command }: EntryRequest,
	{ hold, cost }: Pick<EntryParts, 'hold' | 'cost'>,
	{ reason, report, recommended }: TrustStop,
): Promise<number> {
	await stop_run({
		parts: { issue_number, hold, cost, report },
		command,
		reason,
		should_release: true,
		recommended,
	})

	return FAILURE_EXIT_CODE
}

// Anything but `fresh` is `run:cut --resume`'s answer to act on (`pre-gate-cut.md`), not a new run: the
// token, the section it acts on and its exit code are passed through, and nothing is claimed or read.
function resume_report(issue_number: string, resume: Resume): number {
	console.info(`entry ${session_cite.issue(issue_number)} — resume: ${resume.token}`)
	if (resume.section !== '') console.info(resume.section)

	return resume.code
}

// **A `halfrun` stopped before its commit is resumed, not claimed**: its hold
// is kept over the verified diff, so the claim below would answer `busy` against it. The budget is asked
// first, as for any run; then the hold is adopted and the run goes to the gate, skipping everything up
// to and including implementation. **A `prrun` stopped before its merge is resumed the same way**,
// under the token that says what is left of it.
// Outside a lane child the progress watcher's section, once per session: `run:progress --wait`
// starts in the background, so the section it prints as it starts would reach the session only when
// it exits (joshuafolkken/kit#5696).
function print_watcher_section(): number {
	if (lane_child_marker.is_child_of(process.cwd())) return SUCCESS_EXIT_CODE

	return run_step_section.print_once(run_step_section.PROGRESS)
}

async function resume_stopped(
	{ issue_number, command }: EntryRequest,
	token: string,
	stopped_run: { adopt: (issue: string, command: string) => Promise<boolean> },
): Promise<number> {
	const cost = await check_cost()

	if (cost === run_entry.COST_OVER) {
		const parts = { issue_number, hold: token, cost, report: COST_STOP_NOTE }

		return await stop_run({ parts, command, reason: BUDGET_REASON, should_release: false })
	}

	if (!(await stopped_run.adopt(issue_number, command))) {
		const parts = { issue_number, hold: run_hold_cli.BUSY_VERDICT, cost, report: HOLD_STOP_NOTE }

		return await stop_run({ parts, command, reason: HOLD_REASON, should_release: false })
	}

	console.info(`entry ${session_cite.issue(issue_number)} — resume: ${token}`)

	return print_watcher_section()
}

// The stopped run a decision picks up: a `halfrun` stop resumes at the gate, a `prrun` stop at
// `followup` under its own token. `undefined` for any other start, so the ordinary claim decides.
async function resume_any(
	request: EntryRequest,
	decision: StageDecision,
	stage: StageRead,
): Promise<number | undefined> {
	if (decision.state === run_stage.HALFRUN_STOPPED) {
		return await resume_stopped(request, HALFRUN_RESUME_TOKEN, run_halfrun_resume)
	}

	return stage.prrun_token === undefined
		? undefined
		: await resume_stopped(request, stage.prrun_token, run_prrun_resume)
}

// **A command whose stopping point the issue has already reached redoes nothing** — the stage line is
// the whole report. A merged issue is the exception: the ordinary entry already
// answers it (`already-done`, or `keep-work` over a lane's uncommitted work), so it is left to that.
function is_settled(decision: StageDecision): boolean {
	return decision.is_reached && decision.state !== run_stage.MERGED
}

// A planned issue was planned by `kickoff`, whose entry claims nothing, so the claim that starts past
// the plan writes the `plan` event `run:board` draws 📝 from.
// It is the entry's last write: `lane:breakdown` ends the start to plan at that event, so a lap ending
// after it would leave the stage it ran in (joshuafolkken/kit#5860).
async function mark_planned(issue_number: string, state: StageState): Promise<void> {
	if (state === run_stage.PLANNED) await run_event_plan.emit_plan(issue_number)
}

// **A lane child probes its declared paths before the investigation** (joshuafolkken/kit#5211): a running
// lane that planned one of them since dispatch takes the lane back here, at the cost of the entry
// alone, rather than after the investigation `lane:plan` would otherwise yield on. `lane:plan` has
// already released the hold and noted the yield, so this only reports it — no stop notice, as for
// any yield. A planned issue's `lane:plan`, run next on its plan comment's paths
// (`run-entry-lane-plan.ts`), gives the lane back the same way; any other verdict runs on to the report.
async function yields_at_entry(issue_number: string, state: StageState): Promise<boolean> {
	if (!lane_child_marker.is_child_of(process.cwd())) return false

	const is_yielded = await timed(
		STEP.PROBE,
		async () => await lane_plan_check.yield_at_entry(Number(issue_number)),
	)

	if (is_yielded) return true

	const code = await timed(
		STEP.LANE_PLAN,
		async () => await run_entry_lane_plan.run_at_entry(issue_number, state),
	)

	return code === lane_plan_check.YIELD_EXIT_CODE
}

// The report of a lane given back at the entry, exiting as `lane:plan` does on a yield.
function yield_report(
	issue_number: string,
	{ hold, cost }: Pick<EntryParts, 'hold' | 'cost'>,
): number {
	stop_report(issue_number, hold, cost, YIELD_NOTE)

	return lane_plan_check.YIELD_EXIT_CODE
}

// The entry's own read — the split assessment every run answers before its work — printed here so
// the reader does not spend a turn fetching it.
function print_entry_sections(): number {
	const code = run_step_section.print_section(run_step_section.ENTRY)

	if (code !== SUCCESS_EXIT_CODE) return code

	return print_watcher_section()
}

// The composite report, then the entry's own read — the last thing the entry prints.
async function print_report(
	entry: Pick<EntryParts, 'issue_number' | 'hold' | 'cost'>,
	state: StageState,
	reads: Reads,
): Promise<number> {
	return await timed(STEP.REPORT, async () => {
		const verdict = run_entry.stage_verdict(state, reads.verdict)

		await run_step_progress.record(entry.issue_number, verdict, undefined)

		const prep = { ...reads.prep, is_planned: state === run_stage.PLANNED }
		const code = emit_fitted({ ...entry, verdict }, prep)

		if (code !== SUCCESS_EXIT_CODE) return code

		return print_entry_sections()
	})
}

// The tree is held and the budget allows the run, so the issue is marked as running before its reads
// — the label then shows in the `labels:` line the report below carries.
// The plan event is written only once the run passed the trust gate.
async function proceed(
	request: EntryRequest,
	{ hold, cost }: Pick<EntryParts, 'hold' | 'cost'>,
	state: StageState,
): Promise<number> {
	const { issue_number } = request

	await timed(STEP.LABEL, async () => {
		await run_label.mark(issue_number)
	})
	const reads = await gather_reads(issue_number)

	if (reads.trust_stop) return await stop_untrusted(request, { hold, cost }, reads.trust_stop)

	if (await yields_at_entry(issue_number, state)) return yield_report(issue_number, { hold, cost })

	// The issue the report prints is the one the run has read, so it is the baseline a person's later
	// update is measured against (`issue-watch.ts`).
	await timed(STEP.BASELINE, async () => {
		await issue_watch.record_baseline_here(issue_number)
	})
	await run_entry_adopt_branch.carry_verdict(issue_number)

	const code = await print_report({ issue_number, hold, cost }, state, reads)

	await mark_planned(issue_number, state)

	return code
}

// A stop after this call claimed the hold, which it releases. It exits non-zero though a failed sync
// leaves the hold and the budget tokens both allowing the run.
async function stop_claimed(
	{ issue_number, command }: EntryRequest,
	{ hold, cost }: Pick<EntryParts, 'hold' | 'cost'>,
	{ report, notice }: EntryStop,
): Promise<number> {
	const parts = { issue_number, hold, cost, report }

	await stop_run({ parts, command, should_release: true, ...notice })

	return FAILURE_EXIT_CODE
}

async function claim_run(request: EntryRequest, state: StageState): Promise<number> {
	const { issue_number, command } = request
	const hold = await claim_hold(request)

	if (hold !== run_hold_cli.HOLD_VERDICT) {
		const parts = { issue_number, hold, cost: run_entry.COST_SKIPPED, report: HOLD_STOP_NOTE }

		return await stop_run({ parts, command, reason: HOLD_REASON, should_release: false })
	}

	await run_entry_dispatch.record_missing(Number(issue_number))

	const cost = await check_cost()
	// The entry synchronizes the tree with main before reading the issue (a lane child only when behind).
	const stop =
		cost === run_entry.COST_OVER
			? COST_STOP
			: await timed(STEP.SYNC, async () => await run_entry_adopt_branch.synced(request))

	if (stop !== undefined) return await stop_claimed(request, { hold, cost }, stop)

	return await proceed(request, { hold, cost }, state)
}

// A carried cut is asked first, before anything is read (`run:cut --resume`); `kickoff` claims and cuts
// nothing, so it never asks. `undefined` when no cut is waiting.
async function resume_cut(request: EntryRequest): Promise<number | undefined> {
	if (request.command === run_stage.KICKOFF) return undefined

	const resume = await ask_resume(request.issue_number)

	return resume.token === run_cut_report.FRESH_VERDICT
		? undefined
		: resume_report(request.issue_number, resume)
}

// The stage line, and under it what returned an open pull request for a fix.
function print_stage(issue_number: string, decision: StageDecision, stage: StageRead): void {
	console.info(session_cite.text(run_stage.format_decision(issue_number, decision)))
	if (stage.returned !== undefined) console.info(stage.returned)
}

// `kickoff` stops at the stage line whatever it says — it plans, and claims nothing.
async function open_run(request: EntryRequest): Promise<number> {
	const { issue_number, command } = request
	const cut = await resume_cut(request)

	if (cut !== undefined) return cut

	const stage = await timed(STEP.STAGE, async () => await run_stage_read.read_stage(issue_number))
	const decision = run_stage.decide(stage.state, command, stage.evidence)

	print_stage(issue_number, decision, stage)

	if (command === run_stage.KICKOFF || is_settled(decision)) return SUCCESS_EXIT_CODE

	return (await resume_any(request, decision, stage)) ?? (await claim_run(request, decision.state))
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const request = parse_request(argv)

	if (request === undefined) {
		console.error(USAGE)

		return FAILURE_EXIT_CODE
	}

	if (await run_entry_handoff_root.is_refused(request)) return FAILURE_EXIT_CODE

	return await run_entry_children.within(request.issue_number, async () => await open_run(request))
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const run_entry_cli = {
	HALFRUN_RESUME_TOKEN,
	parse_number,
	parse_request,
	run,
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(ARGV_OFFSET))

export { run_entry_cli }
