import { text } from 'node:stream/consumers'
import { hook_context, type HookContext } from '#scripts/hooks/hook-context'
import { json_value } from '#scripts/lib/json-value'
import { file_reader } from '#scripts/lib/read-file'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_hook_transcript } from '#scripts/time-runtime/time-hook-transcript'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { z } from 'zod'
import { hook_envelope } from './hook-envelope'
import { hook_payload_capture } from './hook-payload-capture'
import { hook_tool_payload } from './hook-tool-payload'
import { josh_environment_file } from './josh-environment-file'
import { stamp_file } from './stamp-file'

// The parts every refusing `PreToolUse` hook needs, held once.
//
// **It exists because the second such hook arrived.** `batch-guard.ts` was the first
//  and carried the whole shell itself: the payload schema, the envelope
// Claude Code understands, the environment switch, and the stamp that makes a refusal
// unrepeatable. The investigation guard needs all four unchanged and only its *rule* differs, so
// copying them across would be the clone `CLAUDE.md` prohibits — and a rule fixed in one copy and
// not the other is the failure that prohibition is about.
//
// **Nothing here decides anything.** Which calls are candidates, what the tail has to say and what
// the refusal reads are each hook's own; this file is the plumbing they were both spelling out.

// Only the four fields a `PreToolUse` hook is handed and reads. Claude Code names the tool it is
// about to run beside a transcript path, so nothing is searched for.
//
// **`agent_id` is what makes a delegated unit answerable with its own file**.
// The path in the payload is the *parent* session's whichever agent issued the call, so without this
// field a guard judges the parent's frozen timeline and refuses nothing at all inside a fork.
const payload_schema = hook_tool_payload.schema.extend({
	transcript_path: z.string().min(1),
	// **`nullish`, not `optional`.** A payload spelling the absent agent as `null` has to read as "no
	// fork"; rejected, it would fail `safeParse` for the whole payload and take the guard off every
	// call of the main line, in silence — the failure every other path here is written to avoid.
	agent_id: z.string().nullish(),
	// The session's model where the harness hands it over (a Codex payload); Claude Code names it on
	// the transcript's assistant entries instead (`scripts/rules/main-model.ts`).
	model: z.string().nullish(),
})
const refusal_schema = z.object({ refused_at_ms: z.number() })

type HookPayload = z.infer<typeof payload_schema>

// No record means nothing has been refused yet, and every span began after instant zero — which is
// the answer wanted: the first qualifying accumulation of a run is refused.
const NEVER_MS = 0

// More than one spelling, because the mistake on this side is silent: a value meant to disable a
// guard that the list does not recognize leaves it on, and the person sees refusals they asked to
// stop.
const DISABLED_VALUES: ReadonlyArray<string> = ['off', '0', 'false', 'no']

// **Read at call time, never cached at module load.** A suite that switches the variable between
// cases — and both hooks' suites do — sees a cached answer as the guard ignoring the switch. A
// guard reads the call's own environment (`HookContext.env`); a caller with none reads the process's.
function is_switch_enabled(key: string, environment: HookContext['env'] = process.env): boolean {
	return !DISABLED_VALUES.includes((environment[key] ?? '').trim().toLowerCase())
}

// The opt-in counterpart of `DISABLED_VALUES`: an unset variable stays off, and only one of these
// spellings turns the switch on. A switch that must default off cannot be read with `is_switch_enabled`
// — that one defaults on — so the value list is spelled out here rather than inverted at the call site,
// keeping a typo from silently enabling what was meant to stay disabled.
const ENABLED_VALUES: ReadonlyArray<string> = ['on', '1', 'true', 'yes']

// Read at call time for the same reason as `is_switch_enabled`, so a suite that switches the variable
// between cases is not answered from a module-load cache.
function is_switch_opt_in(key: string): boolean {
	return ENABLED_VALUES.includes((process.env[key] ?? '').trim().toLowerCase())
}

function parse_hook_payload(raw_payload: string): HookPayload | undefined {
	return json_value.parse_with(raw_payload, payload_schema)
}

const { deny_envelope, flow_rewrite_envelope, notice_envelope, rewrite_envelope } = hook_envelope

// Named after the guard that raised it rather than after any one of them: `create_transcript_guard` is
// the shell three hooks are built from, and a fault that announced the wrong origin would send whoever
// reads it to the wrong file.
function stamp_fault(switch_key: string): string {
	return (
		`⚠ ${switch_key}: the run is past the limit but the refusal stamp could not be written, so this ` +
		`call was allowed rather than refused. Without the stamp a refusal could repeat and wedge the ` +
		`run. Batch the calls that do not need each other anyway, and check the temp directory is writable.`
	)
}

function error_text(error: unknown): string {
	if (error instanceof Error) return error.message

	return typeof error === 'string' ? error : 'a value that is not an error'
}

// **A transcript that does not exist yet is not a fault.** A delegated unit's own file is named before
// anything is written under it, so a fork's first guarded calls read a path with no file behind it —
// `time-hook-transcript.ts` states that "no history" is the honest verdict there. Reported as a fault
// it would print on every early call of every fork, which is the routine case drowning the signal this
// exists to raise.
function fault_notice(switch_key: string, error: unknown): string | undefined {
	if (file_reader.is_absent(error)) return undefined

	const detail = error_text(error)

	return (
		`⚠ ${switch_key}: the guard could not read the run's history, so this call was allowed without ` +
		`being checked — silence here is not evidence that the run is batching. Cause: ${detail}`
	)
}

interface RefusalStamp {
	path: (transcript_path: string) => string
	last_ms: (target: string) => number
	// **Recording is what makes a refusal unrepeatable, so a refusal that could not be recorded is
	// not made.** With nothing written, every later look at the same accumulation qualifies, the same
	// call is refused again, and the run is wedged. Arming first and refusing second turns that from
	// unlikely into impossible, which is why this answers whether it wrote.
	record: (target: string, now_ms: number) => boolean
}

// A record that is absent, unreadable, planted by another account or not the shape written here all
// answer `NEVER_MS`. That direction is the permissive one for a run's first refusal and the dangerous
// one for every later look at the same accumulation, which `record_refusal` is placed in front of.
function last_refusal_ms(target: string): number {
	const raw = stamp_file.read_stamp_text(target)

	if (raw === undefined) return NEVER_MS

	return json_value.parse_with(raw, refusal_schema)?.refused_at_ms ?? NEVER_MS
}

function record_refusal(target: string, now_ms: number): boolean {
	try {
		stamp_file.write_stamp(target, { refused_at_ms: now_ms })

		return true
	} catch {
		return false
	}
}

// One record per session, keyed on the transcript the payload named — what is being tracked is a
// *run*, and a delegated child is a run of its own. Only the prefix differs between hooks, which is
// why that is the whole of what this closes over.
function create_refusal_stamp(prefix: string): RefusalStamp {
	function path(transcript_path: string): string {
		return stamp_file.stamp_path(prefix, transcript_path)
	}

	return { path, last_ms: last_refusal_ms, record: record_refusal }
}

// **`.env` is loaded here rather than through the dispatcher's `tsx_arguments`**; the loader lives in
// `josh-environment-file.ts`, shared with the other commands that read the file themselves.
// Re-exported under this namespace because that is where the hooks reach for it.
//
// **Call it only on the real hook path**, never inside the pure refusal function, so a developer's
// own `.env` cannot decide what the unit tests see.
const { load_environment_file } = josh_environment_file

// What one refusing hook differs from another by, and nothing else. Both existing hooks judge the
// call, derive the transcript, read its tail, ask their own rule and record before refusing — the
// same six steps in the same order — so those steps are here and the three fields below are what a
// hook supplies.
// What a rule may need about the run rather than about the call in hand.
interface GuardRun {
	transcript: string
	now_ms: number
	// The payload's own model, where the harness names one.
	model?: string | undefined
	// The call comes from a delegated unit (the payload names its `agent_id`), not the main line.
	is_unit?: boolean
	// The call's own cwd and environment, which a rule reads in place of the process's.
	context: HookContext
}

// The notice half of a guard's rule, kept optional so a guard that only refuses supplies nothing and is
// untouched. The investigation guard omits it; the batching guard supplies one
// for the whole-file write, which it cannot refuse but can advise.
interface NotifySpec {
	// This disposition's record prefix, distinct from the refusal's so the two dedupe independently and
	// a notice can never move the instant the refusal reads.
	prefix: string
	// The same shape as `should_block`, asked of the tail for a notify-only call. `notified_at_ms` is
	// this disposition's own last-fired instant, never the refusal's.
	should_notify: (tail: string, call: GuardedCall, notified_at_ms: number, run: GuardRun) => boolean
	// The non-blocking text handed to `notice_envelope`, chosen from the call and the tail.
	// A guard now notifies about more than one kind of
	// call — the whole-file write it cannot refuse, and, in a lane child, a refusable call whose refusal
	// is downgraded to a notice — and the two want different wording, so the text is a function of the
	// call. It is handed the tail as well so a notice can name the concrete calls the run just issued
	// one-per-turn (#2276); a guard whose wording is fixed is free to ignore it.
	text: (call: GuardedCall, tail: string) => string
}

// The two instants a pre-refusal warning reads: the refusal's own record, read and never written, so
// the warning counts in the same frame the refusal will; and the warning's own last firing, which a
// guard may read to speak once per accumulation (the batching warning does; the investigation warning
// does not, so it repeats on each search call of the boundary turn).
interface WarnRecord {
	refused_at_ms: number
	warned_at_ms: number
}

// **The pre-refusal warning**: a counting guard refuses on a count the model cannot see,
// so one step before the refusal the guard names the count and its threshold. It never refuses and
// never touches the refusal's record — the judgment, its text and its stamp stay the guard's own.
interface WarnSpec {
	// The warning's own record prefix, apart from the refusal's and the notice's.
	prefix: string
	// The one-line warning where the call in hand brings the count one short of the refusal, else
	// `undefined`.
	text: (tail: string, call: GuardedCall, run: GuardRun, record: WarnRecord) => string | undefined
}

interface TranscriptGuardSpec {
	// Keeps one hook's refusal record out of the other's.
	prefix: string
	// The environment variable that switches this hook off, so one being off leaves the other on.
	switch_key: string
	// Whether this call is one the hook may refuse at all, judged **before** the transcript is read:
	// most of a run's calls are ones the hook could never refuse, and a quarter-megabyte tail read for
	// each of them would be paid inside a hook that is holding the call.
	is_candidate: (call: GuardedCall, context: HookContext) => boolean
	// This hook's own rule, over the tail. `run` carries what a rule may need about the *run* rather
	// than about the call — the transcript the stamps are keyed on, and the instant this decision is
	// being made — because a rule may have to ask what **another** hook has already recorded, and
	// whether that record is about the call in hand or an earlier one. A rule that needs neither is
	// free to declare three parameters and ignore it.
	should_block: (tail: string, call: GuardedCall, refused_at_ms: number, run: GuardRun) => boolean
	// What the model is told. The deny reason is the only text that reaches it.
	reason: string
	// **The optional notice disposition**. Supplied, it lets a guard emit a
	// non-blocking notice for a call it does not refuse. Its record lives under a prefix of its own.
	notify?: NotifySpec
	// The optional pre-refusal warning, asked only where the refusal and the notice both stayed clear.
	warn?: WarnSpec
}

// What one hook invocation decided. **`fault` is the half that did not exist**:
// every failure still allows the call, but a failure that nobody can see is indistinguishable from a
// run that was batching properly — so the guard could be dead for two hours and read as satisfied.
// `reason` refuses; `fault` allows and says so.
interface GuardOutcome {
	reason: string | undefined
	// **A notice, not a refusal**. Set where a notify-only call — a whole-file
	// write — reached the limit; the call still proceeds, and `notice_envelope` carries this to the
	// model and the person with no `permissionDecision`. Never set together with `reason`: the block
	// path decides first and returns before the notice path is asked.
	notice: string | undefined
	fault: string | undefined
}

const NO_OUTCOME: GuardOutcome = { reason: undefined, notice: undefined, fault: undefined }

interface GuardOptions {
	now_ms?: number
	context?: HookContext
}

interface TranscriptGuard {
	is_enabled: (environment?: HookContext['env']) => boolean
	refusal_path: (transcript_path: string) => string
	refusal: (raw_payload: string, options?: GuardOptions) => string | undefined
	outcome: (raw_payload: string, options?: GuardOptions) => GuardOutcome
}

interface FireResult {
	fired: boolean
	fault: string | undefined
}

// The three the guard closes over: the spec, and one record per disposition. Bundled so the functions
// below stay within the parameter limit, and so a further disposition adds a field rather than a
// parameter to every one of them.
interface GuardParts {
	spec: TranscriptGuardSpec
	stamp: RefusalStamp
	notify_stamp: RefusalStamp | undefined
	warn_stamp: RefusalStamp | undefined
}

// `GuardParts` plus what this one call is: the tail read for it, the call itself, and the run it sits
// in. Built once per payload and handed to whichever disposition asks.
interface GuardContext extends GuardParts {
	tail: string
	call: GuardedCall
	run: GuardRun
}

// Ask one disposition's rule against its own record, and if the rule fires, arm the record so it
// cannot repeat on the call in hand. **Recording before firing is what makes a refusal unrepeatable**,
// so a disposition that cannot record does not fire — it reports the fault instead of risking the
// wedge, which is the half `scripts/hooks/batch-guard.ts` names. Shared by the refusal and the notice so the
// arm-then-fire order is written once.
function fire_once(
	stamp: RefusalStamp,
	run: GuardRun,
	should_fire: (last_fired_ms: number) => boolean,
	switch_key: string,
): FireResult {
	const target = stamp.path(run.transcript)

	if (!should_fire(stamp.last_ms(target))) return { fired: false, fault: undefined }
	if (!stamp.record(target, run.now_ms)) return { fired: false, fault: stamp_fault(switch_key) }

	return { fired: true, fault: undefined }
}

function block_outcome(context: GuardContext): GuardOutcome {
	const { spec, stamp, tail, call, run } = context
	const result = fire_once(
		stamp,
		run,
		(last_fired_ms) => spec.should_block(tail, call, last_fired_ms, run),
		spec.switch_key,
	)

	if (result.fired) return { reason: spec.reason, notice: undefined, fault: undefined }

	return { reason: undefined, notice: undefined, fault: result.fault }
}

function notify_outcome(context: GuardContext): GuardOutcome {
	const { spec, notify_stamp, tail, call, run } = context

	if (notify_stamp === undefined || spec.notify === undefined) return NO_OUTCOME

	const { notify } = spec
	const result = fire_once(
		notify_stamp,
		run,
		(last_fired_ms) => notify.should_notify(tail, call, last_fired_ms, run),
		spec.switch_key,
	)

	if (result.fired) return { reason: undefined, notice: notify.text(call, tail), fault: undefined }

	return { reason: undefined, notice: undefined, fault: result.fault }
}

// A warning cannot wedge a run (the call proceeds), so an unwritten record only lets it speak again.
// The warning is best-effort: `combine_outcomes` (pretool-guard.ts) shows it only when no other guard
// refuses the call and no demoted notice takes it, yet its stamp is recorded either way. A refusal
// and its RULE_POINTER are unchanged.
function warning_disposition(context: GuardContext): GuardOutcome {
	const { spec, stamp, warn_stamp, tail, call, run } = context

	if (warn_stamp === undefined || spec.warn === undefined) return NO_OUTCOME

	const target = warn_stamp.path(run.transcript)
	const record = {
		refused_at_ms: stamp.last_ms(stamp.path(run.transcript)),
		warned_at_ms: warn_stamp.last_ms(target),
	}
	const notice = spec.warn.text(tail, call, run, record)

	if (notice === undefined) return NO_OUTCOME

	warn_stamp.record(target, run.now_ms)

	return { reason: undefined, notice, fault: undefined }
}

// **The warning fails open on its own.** It is asked only after the refusal and the notice stayed
// clear, so the call was already checked; a warning that throws leaves the outcome a guard without one
// gives, rather than the outer fault that would claim the call went unchecked.
function warn_outcome(context: GuardContext): GuardOutcome {
	try {
		return warning_disposition(context)
	} catch {
		return NO_OUTCOME
	}
}

function is_clear(outcome: GuardOutcome): boolean {
	return outcome.reason === undefined && outcome.notice === undefined && outcome.fault === undefined
}

// The block path decides first, and the notice is asked only where it stayed clear. The two never
// both fire — a refusable call never notifies and a whole-file write never blocks — so this ordering
// only keeps a block fault from arming the notice record over a fault the run already has to see. The
// pre-refusal warning is last: it speaks only on a call nothing else spoke on.
function disposition_outcome(context: GuardContext): GuardOutcome {
	const blocked = block_outcome(context)

	if (!is_clear(blocked)) return blocked

	const notified = notify_outcome(context)

	return is_clear(notified) ? warn_outcome(context) : notified
}

function guard_reason_for_payload(
	parts: GuardParts,
	payload: HookPayload,
	now_ms: number,
	hook: HookContext,
): GuardOutcome {
	const call = { name: payload.tool_name, input: payload.tool_input }

	if (!parts.spec.is_candidate(call, hook)) return NO_OUTCOME

	// A hook firing inside a delegated unit is handed the *parent's* path, so the fork's own file is
	// derived here rather than judged from the parent's frozen timeline.
	const transcript = time_hook_transcript.transcript_of(payload.transcript_path, payload.agent_id)
	const tail = transcript_tail.read_tail(transcript)
	const is_unit = typeof payload.agent_id === 'string' && payload.agent_id.length > 0
	const run = { transcript, now_ms, model: payload.model ?? undefined, is_unit, context: hook }

	return disposition_outcome({ ...parts, tail, call, run })
}

function guard_outcome(
	parts: GuardParts,
	raw_payload: string,
	now_ms: number,
	hook: HookContext,
): GuardOutcome {
	const payload = parse_hook_payload(raw_payload)

	if (payload === undefined || !is_switch_enabled(parts.spec.switch_key, hook.env)) {
		return NO_OUTCOME
	}

	return guard_reason_for_payload(parts, payload, now_ms, hook)
}

function create_transcript_guard(spec: TranscriptGuardSpec): TranscriptGuard {
	const stamp = create_refusal_stamp(spec.prefix)
	// A record of its own for the notice, only where a notify spec is supplied. Keyed on its own prefix
	// so a notice never spends the refusal's stamp.
	const notify_stamp = spec.notify ? create_refusal_stamp(spec.notify.prefix) : undefined
	const warn_stamp = spec.warn ? create_refusal_stamp(spec.warn.prefix) : undefined
	const parts = { spec, stamp, notify_stamp, warn_stamp }

	function is_enabled(environment: HookContext['env'] = process.env): boolean {
		return is_switch_enabled(spec.switch_key, environment)
	}

	// **Every failure allows the call.** An unreadable transcript, a half-written tail, a temp directory
	// that cannot be written — each ends as "no refusal", for the same reason `format-edited-file.ts`
	// swallows a formatter it could not start: a hook that failed closed would stop a run over its own
	// plumbing. A payload that is not JSON names no call to judge, so it ends with no outcome at all.
	//
	// **What changed is that it no longer does so in silence**. The call still
	// goes through — failing open is the right call and is not being revisited — but the fault comes
	// back as text the run can see, so "the guard said nothing" and "the guard could not look" stop
	// being the same observation.
	function outcome(
		raw_payload: string,
		{ now_ms = Date.now(), context = hook_context.from_process() }: GuardOptions = {},
	): GuardOutcome {
		try {
			return guard_outcome(parts, raw_payload, now_ms, context)
		} catch (error) {
			return { reason: undefined, notice: undefined, fault: fault_notice(spec.switch_key, error) }
		}
	}

	function refusal(...call: Parameters<typeof outcome>): string | undefined {
		return outcome(...call).reason
	}

	return { is_enabled, outcome, refusal, refusal_path: stamp.path }
}

// Write one already-resolved outcome, so a caller that has to await its rule (the watcher guard reads
// the lane registry and the life record) can compute the outcome first and hand it here.
// Nothing reaches stdout on the ordinary call, so what the harness parses
// stays empty unless the call is being refused.
function emit_outcome(outcome: GuardOutcome): void {
	const { reason, notice, fault } = outcome

	if (reason !== undefined) process.stdout.write(`${deny_envelope(reason)}\n`)
	else if (notice !== undefined) process.stdout.write(`${notice_envelope(notice)}\n`)
	else if (fault !== undefined) process.stdout.write(`${notice_envelope(fault)}\n`)
}

// Run from a terminal there is no payload coming, and waiting for one looks like a hang.
function report_no_payload(command: string): void {
	process.stderr.write(
		`${command} reads a Claude Code hook payload on stdin; it is not run by hand.\n`,
	)
}

// A hook entry's whole main: the hand-run notice from a terminal, else the payload on stdin handed to
// `respond` once `.env` is loaded.
async function respond_from_stdin(
	command: string,
	respond: (raw: string) => Promise<void> | void,
): Promise<void> {
	if (process.stdin.isTTY) {
		report_no_payload(command)

		return
	}

	const raw_payload = await text(process.stdin)

	load_environment_file()
	hook_payload_capture.capture(command, raw_payload)
	await respond(raw_payload)
}

const hook_decision = {
	DISABLED_VALUES,
	ENABLED_VALUES,
	NEVER_MS,
	create_refusal_stamp,
	create_transcript_guard,
	deny_envelope,
	emit_outcome,
	flow_rewrite_envelope,
	is_switch_enabled,
	is_switch_opt_in,
	load_environment_file,
	notice_envelope,
	parse_hook_payload,
	respond_from_stdin,
	rewrite_envelope,
	stamp_fault,
}

export type { GuardOutcome, GuardRun, TranscriptGuard, TranscriptGuardSpec, WarnRecord }
export { hook_decision }
