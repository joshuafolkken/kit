import { hook_decision } from '#scripts/josh/hook-decision'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'
import { answered_decision, type AnsweredDecision } from './answered-decision'
import { command_block } from './command-block'
import { concise_reply } from './concise-reply'
import { deferral_owner } from './deferral-owner'
import { design_stop } from './design-consultation'
import { filing_offer } from './filing-offer'
import { lane_background } from './lane-background'
import { lane_park } from './lane-park'
import { reply_close, type CloseFacts } from './reply-close'
import { reply_language } from './reply-language'
import { reply_url } from './reply-url'
import { stop_decision, type StopDecision } from './stop-decision'

// The stop-time rules, delivered on the `Stop` hook.
//
// **It exists because `.claude/settings.json` wired no `Stop` event.** The four events it did wire
// (`SessionStart` / `UserPromptSubmit` / `PreToolUse` / `PostToolUse`) can catch the moment a call is
// about to run, but not the moment a run *stops* or *reports* — so three rules whose inputs are all
// mechanically readable could not be enforced structurally (`prompts/collaboration-workflow/rule-delivery.md`).
//
// **No second decision engine.** This loads on the same `hook_decision` foundation the PreToolUse
// guards share — the `.env` load and the switch — and reuses `lane-park`'s stop-notification judgement
// and `run:hold`'s record read rather than re-deriving either. What differs is only the event: a
// `Stop` payload has no tool call, and it blocks with `{"decision":"block"}` rather than a PreToolUse
// permission envelope. The stop guard is a second *entry* on the one foundation, exactly as
// `pretool-guard` is one — not a second copy of the plumbing.
//
// **A rule whose answer is fixed acts; only a rule that needs judgement refuses** (joshuafolkken/kit#3919).
// The stop notification and the hold release are each one mechanical operation the
// hook can run itself, so they come back as `actions` and the stop goes through: a refusal is a whole
// model turn spent re-reading the context to run a command the hook already knew. `stop-actions.ts`
// runs them, and only an action that fails falls back to its refusal. The rest — the reply's language,
// an unattended filing offer, a lane's index request or running task, a headless parent's wait — need
// the model, so they still block with `{"decision":"block"}`, the one channel a `Stop` hook has to it;
// `stop_hook_active` caps a false positive at a single wasted turn.

const SWITCH_ENV_KEY = 'JOSH_STOP_GUARD'
const BLOCK_DECISION = 'block'

// Only the fields the stop rules read. `last_assistant_message` is the turn's session-facing text —
// Claude Code hands it directly so the transcript's async lag is never in the rules' path.
const stop_payload_schema = z.object({
	transcript_path: z.string().min(1),
	stop_hook_active: z.boolean().nullish(),
	last_assistant_message: z.string().nullish(),
})

type StopPayload = z.infer<typeof stop_payload_schema>

// What one stop looks like to the rules, computed once by the CLI from the payload and the world.
interface StopContext {
	// The Issue the `run:hold` record for this working tree names (`held` or `stale`) — `new` for an
	// unnumbered entry — or `undefined` when no record is in place.
	hold_issue: string | undefined
	// That record is this session's own run's, or its owner cannot be told (`run-hold-session.ts`). A
	// hold another run took is that run's pause to announce and release, never this session's.
	hold_owned: boolean
	// The person opened this turn with a question: the reply answers someone at the session, not a
	// pause waiting on them (`stop-decision.ts` → `is_question`).
	answers_question: boolean
	// `git status --porcelain` came back empty.
	tree_clean: boolean
	// That record carries a `prrun` stop mark: the run stopped at a green pull
	// request and keeps the hold over a clean tree on purpose, so a person can look before it merges.
	prrun_stopped: boolean
	// A `confirmation` notify is on this run's transcript tail, or the hook's own send is recorded on the
	// hold since the pause began (`run-hold-session.ts` → `is_notified_since`).
	notified: boolean
	// The turn's session-facing reply text.
	message: string
	// The person's last prompt on the tail — `undefined` when none is on it (`last_prompt.person_prompt`).
	prompt: string | undefined
	// A task notification or a subagent's hand-back opened this turn, not the person —
	// `last_prompt.is_notice_turn`.
	notice_turn: boolean
	// This stop already forced a continuation earlier in the prompt — the loop-breaker Claude Code
	// documents, so a run that will not comply is not blocked forever.
	stop_hook_active: boolean
	// This turn ended at a cut — its record is in place, or this turn relaunched the successor that may
	// already have cleared it (`stop-guard.ts` → `is_cut_stop`). A dispatched lane child ends its turn at
	// the cut holding the tree by design and hands off to a fresh process (`pre-gate-cut.md`), so that
	// turn-end is an automatic continuation, not the person-waiting pause the block rules are for.
	cut_pending: boolean
	// An Issue filing no guard refused is on this run's transcript tail — `turn_filings`' count.
	filed: boolean
	// This turn owes no design hand-off — `design_stop.is_consulted`.
	design_consulted: boolean
	// The unit dispatched this turn has answered it, or none is owed — `design_stop.is_answered`.
	design_returned: boolean
	// The reply's decision table repeats one an earlier turn showed — `design_stop.is_decision_repeated`.
	decision_repeated: boolean
	// The decisions the reply lists that the person already answered this session —
	// `answered_decision.repeated_asks`.
	repeated_asks: ReadonlyArray<AnsweredDecision>
	// The owner of the repository the session runs in, or `undefined` when it cannot be read.
	session_owner: string | undefined
	// This session is a headless `backlogrun` parent with lanes still in flight and no cut handed its
	// record off — `run-headless.ts` → `must_keep_waiting`.
	headless_waiting: boolean
	// How many headless-wait refusals sit on this run's transcript tail — the spin bound below.
	headless_refusals: number
	// This session is a dispatched lane child for this checkout — `lane_child_marker.is_child_of`.
	lane_child: boolean
	// This lane child ends with nothing left on its Issue — `lane_park.is_unrecorded_end`.
	lane_unrecorded: boolean
	// This session is a child kit started headless — a lane, hand-off or beside child —
	// `run_headless.is_started_child`. Nothing re-invokes it once its turn ends.
	started_child: boolean
	// A background task this run launched — a command or a subagent — has not finished —
	// `lane_background.pending_background_ids` over the transcript tail.
	background_pending: boolean
	// A backgrounded subagent this run launched has not finished — `lane_background.pending_agent_ids`.
	// Apart from `background_pending`, since only a subagent is sure to end.
	agent_pending: boolean
	// A subagent delegated since the person's last prompt has not returned — `pending_agent_ids` over
	// `last_prompt.since_person`, read back to that prompt past the tail when it is off it. False once a
	// wait refusal has been sent since that prompt: one per prompt (`reply_close.is_wait_refused`).
	delegated_out: boolean
	// A backgrounded command this run launched has not finished — `lane_background.pending_command_ids`.
	// Apart from `agent_pending`, since the two are waited on differently.
	command_pending: boolean
	// A background task's completion notice is queued on the tail but not yet delivered —
	// `queued_notice.queued_notice_ids`. Its delivery resumes this session at once.
	notice_queued: boolean
	// This lane child handed its region to a running detached ship — `lane_handoff.is_handed_off`.
	// The supervisor notifies on its own outcome, so nobody waits on this stop.
	handed_off: boolean
	// The resolved `JOSH_SESSION_LANG` — `session_language.resolve_session_lang`.
	session_lang: string
	// This session is an agent kit launched under `claude -p` — `agent_headless.is_headless`.
	// No person reads its reply, so the rules on how a reply is written stand down.
	headless_agent: boolean
	// This session drives a live `backlogrun` carry record — `run_headless.is_backlog_parent`.
	// With `headless_agent` and `lane_child`, what makes a run unattended.
	backlog_parent: boolean
}

// The operations the hook runs itself instead of refusing — each carries what it acts on.
type StopAction =
	| { kind: 'notify'; issue: string; message: string; decision: StopDecision }
	| { kind: 'release'; issue: string }

// `reason` refuses the stop; otherwise `actions` run, and `blocks_on_failure` says whether a failed one
// falls back to its refusal — never past the loop-breaker.
interface StopOutcome {
	reason: string | undefined
	actions: ReadonlyArray<StopAction>
	blocks_on_failure: boolean
}

const NO_OUTCOME: StopOutcome = { reason: undefined, actions: [], blocks_on_failure: false }

// **A mid-workflow stop is announced off-screen before it happens.** `CLAUDE.md` → "Mid-workflow stop
// notification" requires the `confirmation` Telegram before any pause; the hold is what says a run is
// mid-workflow, and the transcript is what says the notify was sent. The hook sends it; this reason is
// only the fallback for a send that failed.
const STOP_NOTIFY_REASON =
	'⛔ mid-workflow stop notification: this working tree is still held by a run and no `confirmation` ' +
	'Telegram was sent this turn. Send ' +
	'`pnpm josh notify --task-type confirmation --issue-url "<url>" --body=$\'<reason>\' ' +
	'--recommended "<choice>" --alternative "<choice>"` (`rule-delivery.md` → "stop-notify"), ' +
	'then confirm in one line that it was sent — do not repeat your previous reply.'

// **A clean tree that still holds is a tree the next run will trample.** `working-tree-hold.md`: a stop that
// leaves the tree clean releases the hold; a `halfrun` pre-commit stop and a `needs-human-review` stop
// keep it because their tree is dirty, which is why this row is silent whenever the tree is not clean.
// The hook releases it; this reason is only the fallback for a release that failed.
const HOLD_RELEASE_REASON =
	'⛔ working-tree hold not released: this working tree is clean but its `run:hold` record is still in ' +
	'place. Release it with `pnpm josh run:release <N>` (bare for a `new` entry; ' +
	'`working-tree-hold.md`), then confirm in one line that it was released — do not repeat your ' +
	'previous reply.'

// **An offer to file in an unattended run is a Tier A filing deferred to nobody**.
// The judgement is already made, so the reason hands over the filing chain rather than a question; the
// rule itself is resident in `observation-filing.md` and only pointed at. **An interactive session asks
// first**: there the offer is the correct reply, so `needs_filing` is silent.
const FILING_OFFER_REASON =
	'⛔ filing offer: your reply offers to file an Issue instead of filing it, and this run is ' +
	'unattended — nobody is there to answer. Run ' +
	'`pnpm josh issue:file "<title>" --body-file <path>` (Tier A, ' +
	'`observation-filing.md`), then end with the one-line citation of what was filed; do not repeat ' +
	'your previous reply. If it is not worth filing after all, say so in one line instead.'

// **A headless parent's turn-end is its process's end**. Under `claude -p` the
// background waits die with the turn, so the lanes lose their parent and nothing re-invokes it. The
// reason hands over the foreground wait rather than a question, because there is nobody to answer one.
// The refusal's opening, which the transcript tail is counted by.
const HEADLESS_WAIT_MARKER = '⛔ headless parent:'

// Refusals with no foreground wait between them before the loop-breaker is honoured again. A parent
// that obeys runs a wait after each refusal, which resets the count; one that only re-stops piles them
// up. The bound lets that one end when "in flight" is a kept lane no child is working in
// (`backlogrun-park.md`), rather than spinning until the carry record expires.
const HEADLESS_REFUSAL_CAP = 3

// The foreground waits as they appear in a transcript's tool-call input — the JSON `command` field, so
// the refusal's own prose, which names the same commands, never matches. `run:progress --wait` is not
// one: it streams its reports and runs until work arrives, so it is started in
// the background, where it lives as long as the turn the foreground wait keeps open.
const HEADLESS_WAIT_CALLS = ['"command":"pnpm josh lane:await']

const HEADLESS_WAIT_BODY =
	' this is a `claude -p` `backlogrun` parent with lanes in flight, and ending this turn kills the ' +
	'process and its background waits. Hand the loop back with ' +
	'`pnpm josh run:carry --cut` (or `--end` when the run is over), then end the turn ' +
	'(`backlogrun-progress.md`).'

const HEADLESS_WAIT_REASON = `${HEADLESS_WAIT_MARKER}${HEADLESS_WAIT_BODY}`

// **A lane child never asks a person for the index**. The index rule protects
// a person's own staging, and a lane is a per-run work tree with none to protect; the sanctioned commit
// flow is already authorized, so the reason hands it over instead of letting the run wait on a person.
// Both halves must appear — an index command and a request for permission — so a report that merely
// names `git add` is not refused.
const INDEX_COMMAND_PATTERN = /git (?:add|stage|rm --cached|restore --staged|restore -S)\b/u
const PERMISSION_PATTERN = /許可|承認|permission|approve|approval|authorization/iu
const LANE_INDEX_REASON =
	'⛔ lane index permission: this is a dispatched lane child (`JOSH_LANE_CHILD`) and your reply asks ' +
	'a person for permission to change the git index. That is Tier A here (`chain-rule.md`): remove any ' +
	'conflict markers, run `pnpm josh git -y` (it stages and commits, a conflicted merge included) and ' +
	'continue the run — do not repeat your previous reply.'

function asks_index_permission(message: string): boolean {
	return INDEX_COMMAND_PATTERN.test(message) && PERMISSION_PATTERN.test(message)
}

function needs_index_route(context: StopContext): boolean {
	return context.lane_child && asks_index_permission(context.message)
}

// **A refusal is the turn's only input, so it names the language the answer is written in**.
// The session-language line reaches a turn only through `UserPromptSubmit`;
// a turn this hook continues has no prompt, and an English refusal read alone was answered in English.
function language_note(lang: string): string {
	return (
		`Write your reply in the session language (JOSH_SESSION_LANG: ${lang}); code, commands and ` +
		'identifiers stay as they are.'
	)
}

// **A reply that drifted out of the session language is sent back once to be rewritten**.
// The drift persists — each turn matches the language of the one before — so
// the rewrite has to happen on the turn it starts; `stop_hook_active` bounds it to one.
function build_language_reason(lang: string): string {
	return (
		`⛔ session language: your reply is not written in the session language (JOSH_SESSION_LANG: ` +
		`${lang}). Rewrite it in that language and keep writing in it on the turns that follow, whatever ` +
		'language a notification, tool output or hook message was in (`CLAUDE.md` → "Output language").'
	)
}

function language_reason(context: StopContext): string | undefined {
	if (!reply_language.is_mismatch(context.message, context.session_lang)) return undefined

	return build_language_reason(context.session_lang)
}

// **A reply's narrative over the limit is refused once, asking for no resend** — `concise-reply.ts`.
function concise_reason(context: StopContext): string | undefined {
	if (!concise_reply.is_over(context.message, context.prompt)) return undefined

	return concise_reply.build_reason(context.message)
}

// **A command in a table cell or list item is sent back once** — `command-block.ts`.
function command_reason(context: StopContext): string | undefined {
	return command_block.has_inline_command(context.message) ? command_block.REASON : undefined
}

// **A bare URL run into a non-ASCII character is sent back once** — `reply-url.ts`.
function url_reason(context: StopContext): string | undefined {
	return reply_url.has_run_on_url(context.message) ? reply_url.REASON : undefined
}

// The rules on how the reply is marked up: its inline commands, then its URLs.
function markup_reason(context: StopContext): string | undefined {
	return command_reason(context) ?? url_reason(context)
}

// The sessions no person answers: one kit launched under `claude -p` (a lane child, a woken session), a
// dispatched lane child, or the `backlogrun` parent the user handed the backlog to.
function is_unattended(context: StopContext): boolean {
	return context.headless_agent || context.lane_child || context.backlog_parent
}

function needs_filing(context: StopContext): boolean {
	if (!is_unattended(context) || context.filed) return false

	return (
		filing_offer.offers_filing(context.message) &&
		filing_offer.is_first_party_target(context.message, context.session_owner)
	)
}

// **A running background subagent stands both hold rules down**. Its completion
// notice re-invokes the session, so the turn-end is a wait on the run's own work, not on a person — a
// notify there says "nothing needed" and dilutes the ones that do. A backgrounded command does not
// count: a dev server never ends, and a stop behind it would leave a person silently waiting. A started
// child (lane, hand-off or beside) never reaches this with a task running: `needs_background_wait` answers it first.
//
// **A lane handed to the detached ship stands them down too**: the hold now
// belongs to the supervisor driving the merge, and the person hears from that supervisor's own notify.
//
// **Another run's hold stands them down as well**: the pause and the claim are that run's.
//
// **So does a completion notice queued but not yet delivered** (joshuafolkken/kit#7749): its delivery
// resumes the session a moment after this stop, which is no pause.
function is_held_idle(context: StopContext): boolean {
	if (context.hold_issue === undefined || !context.hold_owned) return false

	return !context.agent_pending && !context.handed_off && !context.notice_queued
}

// **A stop that answers the person's question is no pause** (joshuafolkken/kit#3961): they are reading
// the reply where it was written, whatever the tree's hold says.
//
// **A lane child's stop owes no notify** (joshuafolkken/kit#7605): its stop for a person is a park,
// which notifies nobody, and any other stop — a wait on a prerequisite — the driver resumes by itself.
function needs_notify(context: StopContext): boolean {
	if (context.lane_child) return false

	return is_held_idle(context) && !context.notified && !context.answers_question
}

// The notify a stop owes but cannot send: its reply names no decision to announce.
function needs_decision(context: StopContext): boolean {
	return needs_notify(context) && stop_decision.decision_of(context.message) === undefined
}

// A background task still running, or its notice undelivered, makes a nothing-left close false
// (joshuafolkken/kit#9004).
function is_work_pending(context: StopContext): boolean {
	return (
		context.background_pending ||
		context.agent_pending ||
		context.command_pending ||
		context.notice_queued
	)
}

// What the close checks read: pending work makes a nothing-left close false.
function close_facts(context: StopContext): CloseFacts {
	return { is_pending: is_work_pending(context), is_notice_turn: context.notice_turn }
}

// **A reply with no close line is sent back once** — `reply-close.ts`. An unattended session's reply
// has no person closing the session, a held stop's decision refusal already asks for the close, and a
// one-line no-news reply to an automated notice follows a reply that already closed — unless it says
// nothing is left while work is pending.
function is_close_exempt(context: StopContext): boolean {
	if (reply_close.is_quiet_notice(context.message, context.notice_turn, close_facts(context))) {
		return true
	}

	return is_unattended(context) || needs_decision(context)
}

function close_reason(context: StopContext): string | undefined {
	if (is_close_exempt(context)) return undefined
	const { message, prompt, session_lang } = context

	return reply_close.reason_of(message, prompt, session_lang, close_facts(context))
}

// joshuafolkken/kit#9638: a notice turn while a subagent delegated since the person's last prompt is
// still out replies its close lines alone, so the summary comes once, after every report from that
// prompt is back. An unattended session has no reader to spare.
// The loop-breaker lets its one-line rewrite stop unchecked, so a drifted language is named in the
// same refusal; the refused reply is already shown and never sent again.
function waiting_reason(context: StopContext): string | undefined {
	if (is_unattended(context)) return undefined
	const { message, prompt, session_lang } = context
	const is_waiting = context.notice_turn && context.delegated_out
	const waiting = reply_close.waiting_reason(message, prompt, is_waiting, session_lang)
	if (waiting === undefined) return undefined
	const notes = [waiting, language_reason(context)]

	return notes.filter((note) => note !== undefined).join(' ')
}

// Another refusal of the reply carries the close instruction too, so one follow-up answers both.
function with_close_note(context: StopContext, reason: string): string {
	if (is_close_exempt(context)) return reason
	const { message, prompt, session_lang } = context

	return `${reason}${reply_close.note_of(message, prompt, session_lang, close_facts(context))}`
}

// The rules that read the reply's prose: a reply while a delegated report is out, its language, its
// length, its inline commands and URLs, then its close. The loop-breaker lets the follow-up stop unchecked, so a
// wait, language or length refusal asks for the close too — only the next-step line while work is pending.
function prose_reason(context: StopContext): string | undefined {
	const reason =
		waiting_reason(context) ??
		language_reason(context) ??
		concise_reason(context) ??
		markup_reason(context)
	if (reason === undefined) return close_reason(context)

	return with_close_note(context, reason)
}

function needs_release(context: StopContext): boolean {
	return is_held_idle(context) && context.tree_clean && !context.prrun_stopped
}

// **A deferral with no owner is sent back in every session** (joshuafolkken/kit#8296): unlike the filing
// offer, a consultation session must name the owner or a filing draft too — `deferral-owner.ts`.
function deferral_reason(context: StopContext): string | undefined {
	return deferral_owner.needs_owner(context.message, context.session_owner)
		? deferral_owner.REASON
		: undefined
}

// The rules that read the reply and need the model: the filing offer, the unowned deferral, then the
// language, then the length. **A headless agent's reply has no reader**: its text lands in a stream-json log, so
// correcting its language costs a turn and reaches nobody. A drifted reply
// refused for another reason is not rewritten, but the drift still ends: `block_envelope` appends the
// session-language note to every refusal, so the turn it continues is written in the session language.
function reply_reason(context: StopContext): string | undefined {
	if (needs_filing(context)) return with_close_note(context, FILING_OFFER_REASON)
	const deferral = deferral_reason(context)
	if (deferral !== undefined) return with_close_note(context, deferral)
	if (context.headless_agent) return undefined

	return prose_reason(context)
}

// A new decision table while the dispatched unit has not answered (joshuafolkken/kit#10014): a prompt
// word alone asks for no answer before the stop.
function unanswered_reason(context: StopContext): string | undefined {
	if (context.design_returned) return undefined

	return design_stop.has_new_table(context.message, context.decision_repeated)
		? design_stop.reason()
		: undefined
}

// A design decision with no `design-consultant` dispatch on the design model this turn
// (joshuafolkken/kit#9533), or a table written before it answered — `design-consultation.ts`.
function design_reason(context: StopContext): string | undefined {
	if (context.design_consulted) return unanswered_reason(context)

	const { message, prompt } = context

	const turn = {
		is_notice_turn: context.notice_turn,
		is_decision_repeated: context.decision_repeated,
	}

	return design_stop.has_signal(message, prompt, turn) ? design_stop.reason() : undefined
}

// A reply re-asking a decision the person already answered (joshuafolkken/kit#9845) —
// `answered-decision.ts`. An unattended session has no person who answered.
function answered_reason(context: StopContext): string | undefined {
	if (is_unattended(context) || context.repeated_asks.length === 0) return undefined

	return answered_decision.build_reason(context.repeated_asks)
}

// Sent back once; past the loop-breaker the run has said nothing is awaited, and nothing is sent.
function decision_reason(context: StopContext): string | undefined {
	return needs_decision(context) ? stop_decision.DECISION_REASON : undefined
}

// The headless wait holds past the loop-breaker until the spin bound is reached.
function is_headless_held(context: StopContext): boolean {
	if (!context.headless_waiting) return false

	return !context.stop_hook_active || context.headless_refusals < HEADLESS_REFUSAL_CAP
}

// The headless-wait refusals on a transcript tail since the last foreground wait the parent ran — a
// wait is progress, so only refusals with none between them count toward the spin bound.
function count_headless_refusals(tail: string): number {
	const last_wait = Math.max(...HEADLESS_WAIT_CALLS.map((call) => tail.lastIndexOf(call)))

	return tail.slice(Math.max(last_wait, 0)).split(HEADLESS_WAIT_MARKER).length - 1
}

// **A lane child with a task still running is sent back to wait, not to notify**.
// Its turn-end kills the task, so the notify the hold rules would ask for announces a stop that loses
// the work; the #2606 child obeyed exactly that and its gate died at `exit code 143`. **Any started
// child is held the same way** (joshuafolkken/kit#7858): a `run:handoff` child is no lane child, yet
// nothing re-invokes it either, so its turn-end leaves the work unfinished.
function needs_background_wait(context: StopContext): boolean {
	return (context.lane_child || context.started_child) && context.background_pending
}

// **Only subagents left take their own wait**: their notice comes in when a tool call ends, while a
// command is waited on through the detached ship.
function background_wait_reason(context: StopContext): string {
	if (context.command_pending) return lane_background.LANE_BACKGROUND_STOP_REASON

	return lane_background.LANE_AGENT_STOP_REASON
}

// The two lane rules that mean the run is not pausing at all — ahead of every action, since the notify
// would announce a pause the run has no reason to take.
function lane_reason(context: StopContext): string | undefined {
	if (needs_index_route(context)) return LANE_INDEX_REASON
	if (needs_background_wait(context)) return background_wait_reason(context)

	return undefined
}

// A lane child ending with nothing on its Issue (joshuafolkken/kit#8956). **No lane rule**: the run is
// pausing, so the stop the loop-breaker lets through still runs its actions — a hold left in the lane
// would read `busy` to the next session.
function park_reason(context: StopContext): string | undefined {
	return context.lane_unrecorded ? lane_park.LANE_STOP_PARK_REASON : undefined
}

// The refusals that need the model: the lane rules alone, else the missing park, the reply's own and the
// decision together. **Joined, since the loop-breaker grants one continuation**: a decision or filing
// refusal queued behind another would never be sent, and its stop would pass unenforced.
function model_reason(context: StopContext): string | undefined {
	const lane = lane_reason(context)
	if (lane !== undefined) return lane

	const reasons = [
		park_reason(context),
		reply_reason(context),
		answered_reason(context),
		design_reason(context),
		decision_reason(context),
	].filter((reason) => reason !== undefined)

	return reasons.length === 0 ? undefined : reasons.join('\n\n')
}

// The notify carries the reply's own decision; a reply with none sends nothing (`needs_decision`).
function notify_actions(context: StopContext, issue: string): Array<StopAction> {
	const decision = stop_decision.decision_of(context.message)
	if (decision === undefined || !needs_notify(context)) return []

	return [{ kind: 'notify', issue, message: context.message, decision }]
}

function hold_actions(context: StopContext): Array<StopAction> {
	const issue = context.hold_issue
	if (issue === undefined) return []

	const notify = notify_actions(context, issue)

	return needs_release(context) ? [...notify, { kind: 'release', issue }] : notify
}

// First-wins across the refusals. `stop_hook_active` is the loop-breaker, so a run that already got one
// continuation this prompt may stop; the lane rules go first, then the filing offer, then the language.
//
// **The headless wait comes first and outlasts `stop_hook_active` up to its spin bound**.
// The loop-breaker exists so a person is not wedged behind a rule the run will not satisfy; a headless
// parent has no person, and letting its second stop through is exactly the silent end the rule is for.
// Each continuation it forces is a foreground wait of minutes, and the rule falls silent by itself once
// the lanes finish or a cut hands the record off; refusals with no wait between them are bounded.
function block_reason(context: StopContext): string | undefined {
	if (is_headless_held(context)) return HEADLESS_WAIT_REASON
	if (context.stop_hook_active || context.cut_pending) return undefined

	return model_reason(context)
}

// **The actions run only on the stop that goes through**, so a refused stop never notifies a pause its
// continuation then cancels, while the continuation's own stop, past the loop-breaker, still runs them
// and a failure there no longer refuses. A lane child still waiting on its own work runs none, and a
// pre-gate cut in flight stands everything but the headless wait down: it is a lane child's automatic
// turn-end, not a person-waiting pause.
function runs_actions(context: StopContext, reason: string | undefined): boolean {
	return reason === undefined && !context.cut_pending && lane_reason(context) === undefined
}

function stop_outcome(context: StopContext): StopOutcome {
	const reason = block_reason(context)
	if (!runs_actions(context, reason)) return { ...NO_OUTCOME, reason }

	const actions = hold_actions(context)
	if (actions.length === 0) return NO_OUTCOME

	return { reason, actions, blocks_on_failure: !context.stop_hook_active }
}

// The refusal an action falls back to when the hook could not run it.
function fallback_reason(action: StopAction): string {
	return action.kind === 'notify' ? STOP_NOTIFY_REASON : HOLD_RELEASE_REASON
}

// The documented shape a `Stop` hook blocks with: `reason` is fed back to Claude, which then continues
// instead of stopping. Plain stdout is not it — only this envelope holds the stop. Every reason leaves
// with the session-language note, so no rule can hand the model an English-only turn.
// `notice` is what the hook already did on this stop, shown to the person alongside.
function block_envelope(reason: string, lang: string, notice?: string): string {
	const refusal = { decision: BLOCK_DECISION, reason: `${reason} ${language_note(lang)}` }

	return JSON.stringify(notice === undefined ? refusal : { ...refusal, systemMessage: notice })
}

// The shape a `Stop` hook shows the person a line in without holding the stop: `systemMessage` alone.
function notice_envelope(notice: string): string {
	return JSON.stringify({ systemMessage: notice })
}

function parse_stop_payload(raw_payload: string): StopPayload | undefined {
	return json_value.parse_with(raw_payload, stop_payload_schema)
}

function is_enabled(): boolean {
	return hook_decision.is_switch_enabled(SWITCH_ENV_KEY)
}

const stop_rules = {
	FILING_OFFER_REASON,
	HEADLESS_REFUSAL_CAP,
	HEADLESS_WAIT_REASON,
	HOLD_RELEASE_REASON,
	LANE_INDEX_REASON,
	NO_OUTCOME,
	STOP_NOTIFY_REASON,
	SWITCH_ENV_KEY,
	block_envelope,
	build_language_reason,
	count_headless_refusals,
	fallback_reason,
	is_enabled,
	notice_envelope,
	parse_stop_payload,
	stop_outcome,
}

export type { StopAction, StopContext, StopOutcome }
export { stop_rules }
