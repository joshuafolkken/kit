#!/usr/bin/env tsx
import { agent_headless } from '#scripts/agent/agent-headless'
import { backlog_stalled_spawn } from '#scripts/backlog/backlog-stalled-spawn'
import { repo_party } from '#scripts/discovery/repo-party'
import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { stop_actions } from '#scripts/hooks/stop-actions'
import { hook_decision } from '#scripts/josh/hook-decision'
import { session_language } from '#scripts/josh/session-language'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { lane_handoff } from '#scripts/lane/lane-handoff'
import { cli_entry } from '#scripts/lib/cli-entry'
import { error_text } from '#scripts/lib/error-message'
import { stdout_on_stderr } from '#scripts/lib/stdout-on-stderr'
import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { answered_decision } from '#scripts/rules/answered-decision'
import { design_stop } from '#scripts/rules/design-consultation'
import { lane_background } from '#scripts/rules/lane-background'
import { lane_park } from '#scripts/rules/lane-park'
import { last_prompt } from '#scripts/rules/last-prompt'
import { pre_gate_cut } from '#scripts/rules/pre-gate-cut'
import { queued_notice } from '#scripts/rules/queued-notice'
import { reply_close } from '#scripts/rules/reply-close'
import { stop_decision } from '#scripts/rules/stop-decision'
import { stop_rules, type StopContext, type StopOutcome } from '#scripts/rules/stop-rules'
import { tail_commands } from '#scripts/rules/tail-commands'
import { turn_filings } from '#scripts/rules/turn-filings'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_cut } from '#scripts/run/cut/run-cut'
import { run_cut_report } from '#scripts/run/cut/run-cut-report'
import { run_halfrun_resume } from '#scripts/run/entry/run-halfrun-resume'
import { run_headless } from '#scripts/run/headless/run-headless'
import { run_hold, type RunHold } from '#scripts/run/hold/run-hold'
import { run_hold_session } from '#scripts/run/hold/run-hold-session'
import { run_stranded_detect } from '#scripts/run/stranded/run-stranded-detect'
import { time_hook_transcript } from '#scripts/time-runtime/time-hook-transcript'
import { time_transcript_line } from '#scripts/time-runtime/time-transcript-line'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'

// The `Stop` hook entry: one process that delivers the stop-time rules, running the fixed ones itself
// (`stop-actions.ts`).
// It is the stop-time counterpart of `pretool-guard.ts` — a second entry on the same `hook_decision`
// foundation, not a second copy of it.
//
// **Every failure allows the stop.** A missing transcript, an unreadable hold record, a git status
// that will not read — each ends as "no block", for the same reason the PreToolUse guard fails open:
// a hook that failed closed would wedge a run over its own plumbing. The hook runs the fixed
// operations itself (send the notify, release the hold) and `stop_hook_active` is the backstop, so failing
// open here costs at most a missed nudge, never a stuck run.

// The name a refusal is recorded under in the hook ledger (`hook-ledger.ts`).
const HOOK_NAME = 'stop-guard'
// The Stop hook's `timeout` in `.claude/settings.json`, and how far short of it the overrun is recorded:
// enough for the ledger write to land before the kill.
const HOOK_TIMEOUT_SECONDS = 20
const OVERRUN_MARGIN_SECONDS = 2
const OVERRUN_DEADLINE_MS = (HOOK_TIMEOUT_SECONDS - OVERRUN_MARGIN_SECONDS) * MS_PER_SECOND
const OVERRUN_NOTICE = `stop-guard ran past ${String(HOOK_TIMEOUT_SECONDS - OVERRUN_MARGIN_SECONDS)}s: the ${String(HOOK_TIMEOUT_SECONDS)}s Stop hook timeout kills it and the stop passes unjudged`

// The hold record for this working tree. `unreadable` reads as absent: the safe direction for a stop
// guard is not to act, and an unreadable record is not proof a run is holding.
async function held_record(): Promise<RunHold | undefined> {
	const directory = await run_hold.worktree_directory()
	if (directory === undefined) return undefined

	return run_halfrun_resume.hold_of(run_hold.read_hold(run_hold.hold_path(directory)))
}

// The pause was announced: by a `josh notify` on the tail, or by this hook's own send, recorded on the
// hold since the pause began (joshuafolkken/kit#3961).
function was_notified(hold: RunHold | undefined, tail: string): boolean {
	if (lane_park.mentions_confirmation_notify(tail)) return true

	return (
		hold !== undefined && run_hold_session.is_notified_since(hold, last_prompt.pause_start(tail))
	)
}

// The Issue the hold names, whether it is a `prrun` stop's and this session's own, and whether its
// pause was already announced.
async function hold_facts(
	tail: string,
): Promise<Pick<StopContext, 'hold_issue' | 'hold_owned' | 'notified' | 'prrun_stopped'>> {
	const hold = await held_record()

	return {
		hold_issue: hold?.issue,
		hold_owned: hold === undefined || run_hold_session.is_session_hold(hold),
		notified: was_notified(hold, tail),
		prrun_stopped: hold?.prrun_stop_head !== undefined,
	}
}

// A `confirmation` notify sits on this run's transcript tail. The tail is derived exactly as the
// PreToolUse guards derive it, and the judgement is `lane-park`'s, reused rather than re-spelled.
function session_tail(transcript_path: string): string {
	const transcript = time_hook_transcript.transcript_of(transcript_path, undefined)

	return transcript_tail.read_tail(transcript)
}

// An Issue was filed on this turn — the tail from the last prompt on. The count is `turn_filings`', so
// a filing a guard refused is not counted, and one an earlier turn made does not stand this turn down.
function was_filed(tail: string): boolean {
	return turn_filings.turn_filing_count(tail) > 0
}

// This turn ended at a cut — a record still `carried`, or this turn's `run:cut` relaunching a successor.
// The second covers the successor's resume clearing the record before this stop (joshuafolkken/kit#3936);
// the held cut outside a lane prints no marker, so its person is still notified.
function is_cut_stop(tail: string): boolean {
	if (run_cut.carried_cut_sync() !== undefined) return true

	return tail_commands.answered(
		turn_filings.current_turn(tail),
		pre_gate_cut.takes_the_cut,
		run_cut_report.RELAUNCHED_CUT_MARKER,
	)
}

// The session language the refusal is written for — `respond_from_stdin` has already loaded the `.env`.
function session_lang(): string {
	return session_language.resolve_session_lang().lang
}

// Which session this is — a headless parent, a lane child, a kit-launched agent, the `backlogrun`
// parent — the facts that say whether a person is there to answer.
async function session_role_facts(): Promise<
	Pick<
		StopContext,
		'backlog_parent' | 'headless_agent' | 'lane_child' | 'lane_unrecorded' | 'started_child'
	>
> {
	return {
		lane_child: lane_child_marker.is_child_of(process.cwd()),
		lane_unrecorded: lane_park.is_unrecorded_end(),
		started_child: run_headless.is_started_child(process.env),
		headless_agent: agent_headless.is_headless(),
		backlog_parent: await run_headless.is_backlog_parent(),
	}
}

// The Stop-hook send-backs in a transcript text, read off the harness's own lines.
function feedbacks_of(text: string): ReadonlyArray<string> {
	return text.split('\n').map((line) => time_transcript_line.parse_line(line)?.stop_feedback ?? '')
}

// What the tail says about the turn's prompt: the person's last one, whether a notice opened the turn,
// whether the person opened it with a question, and whether a subagent delegated since that prompt is
// still out (false once a wait refusal was sent since that prompt). **Read past the tail when the prompt is off it**: a
// session's first turn writes large harness lines (skill listing, request blobs) after the prompt, and
// a prompt read as missing exempted that reply from every prompt-keyed rule — the reply close included.
function prompt_facts(
	tail: string,
	transcript_path: string,
): Pick<StopContext, 'answers_question' | 'delegated_out' | 'notice_turn' | 'prompt'> {
	const text = last_prompt.prompt_reach(tail, transcript_path)
	const since_person = last_prompt.since_person(text)
	const is_out = lane_background.pending_agent_ids(since_person).length > 0

	return {
		prompt: last_prompt.person_prompt(text),
		notice_turn: last_prompt.is_notice_turn(text),
		answers_question: stop_decision.is_question(last_prompt.turn_prompt(text)),
		delegated_out: is_out && !reply_close.is_wait_refused(feedbacks_of(since_person)),
	}
}

// Whether the turn owes the design hand-off, and whether the reply's decision table only repeats one an
// earlier turn showed. `transcript_path` widens the search for a relayed dispatch past the tail.
function design_facts(
	message: string,
	tail: string,
	transcript_path: string,
): Pick<
	StopContext,
	'decision_repeated' | 'design_consulted' | 'design_returned' | 'repeated_asks'
> {
	return {
		design_consulted: design_stop.is_consulted(tail, process.env, transcript_path),
		design_returned: design_stop.is_answered(tail, process.env, transcript_path),
		decision_repeated: design_stop.is_decision_repeated(message, tail),
		repeated_asks: answered_decision.repeated_asks(message, tail),
	}
}

type PassContext = Omit<StopContext, 'headless_waiting'>

async function build_context(
	transcript_path: string,
	payload_tail: { stop_hook_active: boolean; message: string },
): Promise<PassContext> {
	const tail = session_tail(transcript_path)

	return {
		...(await hold_facts(tail)),
		tree_clean: !(await run_hold.is_tree_dirty()),
		message: payload_tail.message,
		...prompt_facts(tail, transcript_path),
		stop_hook_active: payload_tail.stop_hook_active,
		cut_pending: is_cut_stop(tail),
		filed: was_filed(tail),
		...design_facts(payload_tail.message, tail, transcript_path),
		session_owner: repo_party.current_owner(),
		...(await session_role_facts()),
		headless_refusals: stop_rules.count_headless_refusals(tail),
		background_pending: lane_background.pending_background_ids(tail).length > 0,
		agent_pending: lane_background.pending_agent_ids(tail).length > 0,
		command_pending: lane_background.pending_command_ids(tail).length > 0,
		notice_queued: queued_notice.queued_notice_ids(tail).length > 0,
		handed_off: lane_handoff.is_handed_off(process.cwd()),
		session_lang: session_lang(),
	}
}

// **A headless parent's cut is written only once no other rule refuses the stop**
// (joshuafolkken/kit#5739). Its turn-end is its process's end, so the stop is where
// `run_headless.hand_back_at_turn_end` hands the loop back; a cut written before another refusal would
// hand off a record the continued session still counts on. The headless wait is asked only after the
// write, where it means the write lost.
async function hand_back_outcome(context: PassContext): Promise<StopOutcome> {
	const released = stop_rules.stop_outcome({ ...context, headless_waiting: false })
	if (released.reason !== undefined) return released

	const is_waiting = await run_headless.hand_back_at_turn_end()

	return is_waiting ? stop_rules.stop_outcome({ ...context, headless_waiting: true }) : released
}

async function stop_outcome_for_payload(raw_payload: string): Promise<StopOutcome> {
	const payload = stop_rules.parse_stop_payload(raw_payload)

	if (payload === undefined || !stop_rules.is_enabled()) return stop_rules.NO_OUTCOME

	const context = await build_context(payload.transcript_path, {
		stop_hook_active: payload.stop_hook_active ?? false,
		message: payload.last_assistant_message ?? '',
	})

	return await hand_back_outcome(context)
}

async function outcome_of(raw_payload: string): Promise<StopOutcome> {
	try {
		return await stop_outcome_for_payload(raw_payload)
	} catch (error) {
		error_text.trace_swallowed('stop_guard.outcome_of', error)

		return stop_rules.NO_OUTCOME
	}
}

// A live carry record is in place — `carried` alone reads as a run. Both report checks below are about
// a carried run: the strand judge reads this very record and returns on anything but `carried`, and a
// stall needs a backlog driver, which begins one before its plan. An `unreadable`
// record a crashed run left behind is no run either.
// The answer is whether that run's owner is still live, and `undefined` where there is no run at all.
// A failed git read — outside a repository, `git rev-parse` exits non-zero — reads as no run, since this
// gate sits ahead of the checks' own swallowing and must not throw into the stop decision either.
async function carried_owner_live(): Promise<boolean | undefined> {
	try {
		const directory = await run_carry.repository_directory()

		if (directory === undefined) return undefined

		const read = run_carry.read_carry(run_carry.carry_path(directory))

		return read.kind === 'carried' ? run_carry.is_owner_live(read.carry) : undefined
	} catch (error) {
		error_text.trace_swallowed('stop_guard.carried_owner_live', error)

		return undefined
	}
}

// The stall check rides the Stop hook because the stop *is* the loop boundary: a run alive but not
// advancing ends turns without dispatching. The strand check rides the same
// boundary and is the step before the stall: it fires when the driver is gone
// — the budget handed off, the owner dead, no supervisor watching. Both only report and swallow their
// own failures, so neither can change the stop decision. An ordinary stop with no run record skips
// both, so it pays one directory read rather than their reads and a stale stream's backlog probe.
//
// **A stall is a live driver not dispatching, so a record whose owner is gone is not asked.** A record
// stands until a person carries or discards it, so a crashed run's would otherwise re-arm the stall's
// `git worktree list` and network backlog probe on every stop in the repository, for a run nobody
// drives. A gone driver is the strand check's question — handed off or not (`run-stranded.ts` →
// `had_driver`) — and that one reads local files only.
//
// **The stall check is started, not awaited** (joshuafolkken/kit#10050): its uncached backlog read took
// 11-12s and held one stop in three (`backlog-stalled-spawn.ts`).
async function run_report_checks(): Promise<void> {
	const is_owner_live = await carried_owner_live()

	if (is_owner_live === undefined) return

	if (is_owner_live) backlog_stalled_spawn.start_stall_check()

	await run_stranded_detect.run_stranded_check()
}

async function decided_envelope(raw_payload: string): Promise<string | undefined> {
	await run_report_checks()

	return await stop_actions.envelope_of(await outcome_of(raw_payload), session_lang())
}

// Nothing reaches stdout on an ordinary stop, so what the harness parses stays empty unless the stop is
// held or the hook acted on it (`stop-actions.ts`). The report checks print too — a strand's skipped
// notify line — and text ahead of the envelope makes the harness drop the refusal, as the #4091 child's
// lane-background block was (joshuafolkken/kit#4101), so everything before the write goes to stderr.
async function decide_and_write(raw_payload: string): Promise<void> {
	const envelope = await stdout_on_stderr.run(async () => await decided_envelope(raw_payload))

	if (envelope === undefined) return

	process.stdout.write(`${envelope}\n`)
	// Read off the written envelope, so a stop held by a failed action is counted beside a bare reason.
	await hook_ledger.record_reason(HOOK_NAME, hook_ledger.blocked_reason(envelope), raw_payload)
}

async function record_overrun(raw_payload: string): Promise<void> {
	process.stderr.write(`${OVERRUN_NOTICE}\n`)

	try {
		await hook_ledger.record_reason(HOOK_NAME, OVERRUN_NOTICE, raw_payload, { is_notice: true })
	} catch (error) {
		error_text.trace_swallowed('stop_guard.record_overrun', error)
	}
}

// The timer's callback: `record_overrun` swallows its own failure, so nothing is left to await.
function on_overrun(raw_payload: string): void {
	void record_overrun(raw_payload)
}

// Counted from the process start, so a slow node start or bundle check counts against the deadline too.
function arm_overrun_deadline(raw_payload: string): NodeJS.Timeout {
	const remaining_ms = Math.max(0, OVERRUN_DEADLINE_MS - process.uptime() * MS_PER_SECOND)
	const timer = setTimeout(on_overrun, remaining_ms, raw_payload)

	timer.unref()

	return timer
}

// **A Stop hook the harness kills at its timeout lets the stop through unjudged**, and a killed process
// cannot record its own kill — so this one records, short of the timeout, that it is about to be killed.
// The notice reaches the ledger beside the refusals (`is_notice`, so it is not counted as a refusal that
// passed) and stderr; a stop decided in time clears the timer.
async function write_stop_decision(raw_payload: string): Promise<void> {
	const timer = arm_overrun_deadline(raw_payload)

	try {
		await decide_and_write(raw_payload)
	} finally {
		clearTimeout(timer)
	}
}

const stop_guard = { OVERRUN_DEADLINE_MS, OVERRUN_NOTICE, outcome_of, stop_outcome_for_payload }

if (cli_entry.is_main(import.meta.url)) {
	await hook_decision.respond_from_stdin('stop:guard', write_stop_decision)
}

export { stop_guard, write_stop_decision }
