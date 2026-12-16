import { cost_blocks } from '#scripts/cost-runtime/cost-blocks'
import { hook_context } from '#scripts/hooks/hook-context'
import {
	time_transcript_line,
	type TranscriptLine,
} from '#scripts/time-runtime/time-transcript-line'
import { delivered_rules, type MeasuredRule } from './delivered-rules'
import { hook_context_line } from './hook-context-line'
import { rule_rewrite } from './rule-rewrite'

// What a rule is worth on the channel that carries it when its delivery has not fired.
//
// **It exists because the eviction order was decided by protection rather than by value.**
// `prompts/collaboration-workflow/residency.md` records that when a rule is trimmed to keep a
// byte count, the sentence that goes is the one no marker pinned — so the
// least-defended text leaves, never the least-useful. Nothing in the repository could tell the two
// apart: `scripts/josh/hook-decision.ts` keeps a once-per-run stamp that answers "has this fired
// yet", never "how often", and no other counter exists.
//
// **The window before a delivery fires is the rule's absence, and it is already recorded.** A
// trigger-delivered rule refuses at most once per run, so every session holds a stretch in which the
// hook has said nothing and only the carried text — the resident copy, where there is one — is
// asking for compliance. Whether the run complied in that stretch is visible in the transcript.
//
// **The unit of observation is a run, not a file.** A session's delegated units are separate
// transcripts, and counting them as sessions would score a parent that counted open Issues and then
// delegated the filing as "trigger reached, not kept" on the unit while missing it on the parent. So
// a caller hands in every text belonging to one run together, and the reading is taken across them.
//
// **A rule with no `keeps` predicate is reported as unmeasured rather than as compliant.** Naming
// the act that counts as keeping a rule is the rule's own business, so it lives on the enumeration
// beside the trigger; a rule that has not declared one is a rule nothing here can score. Scoring it
// 0 would read as "never kept" and scoring it 1 as "always kept", and both are claims the data does
// not make.

// Enough of a refusal to identify which rule spoke. The reasons share a `⛔ ` prefix and diverge
// immediately after it, so the first clause separates them without pinning a whole paragraph that
// re-wraps whenever the text is edited.
const REASON_SIGNATURE_LENGTH = 48
const PERCENT = 100
// **A refusal is an errored result, which is what separates it from a read of the file it is written
// in.** Every signature exists verbatim in the module its rule is written in — the six delivered
// rules in `scripts/rules/delivered-rules.ts`, the batching row's in
// `tools/time/time-batch-guard.ts` — so a session that
// merely opened that file carries the text too — and did so in a result whose `is_error` is false.
//
// **That fact is read off the parsed block, never off the raw line**. The
// test it replaced was `line.includes('"is_error":true')`, which is two mistakes at once: it is
// whitespace- and key-order-sensitive, so a serializer emitting `"is_error": true` would take every
// rule's `refused` column to zero — indistinguishable from a hook that never fired — and it is
// scoped to the *line* rather than to the block, so an errored result sitting beside a successful
// one lent the successful one's text its failure.

interface RuleReading {
	id: string
	// Runs that reached the situation the rule governs. The denominator: a run that never reaches it
	// says nothing about whether the rule would have been kept. **The trigger is that situation only
	// for a rule whose trigger is a neutral act** — filing an Issue, reading one — which a run keeping
	// the rule still performs. Where the trigger is the violation itself, a run that kept the rule
	// never trips it, so the row declares `reaches` and a run counts once it has reached *either* —
	// the union, which equals `reaches` for every row whose trigger it covers.
	sessions: number
	// Of those, the runs that kept the rule unaided — before the trigger fired, or without it firing
	// at all, which is the ordinary case for a row that declares `reaches`. The compliance the carried
	// text earns with no help from the hook.
	unaided_kept: number
	// Of those, the runs in which a refusal was actually delivered.
	refusals: number
	// Of those, the runs in which the hook rewrote the call instead of refusing it
	//  — a delivery that cost no round trip.
	rewrites: number
	// Whether the rule declares what keeping it looks like. False makes `unaided_kept` meaningless.
	is_measurable: boolean
}

interface IssuedCall {
	name: string
	input: unknown
}

// **What a predicate is asked against beside the call: the turn it went out in, and the run it belongs
// to**. The two travel as one parameter because every observer below takes
// both, and passing them separately would put each one over the four-parameter limit. `run` is every
// call the run issued, in timeline order, so a predicate reading it sees the whole run whatever point
// of it the walk has reached — which is right for `reaches`, a question about *whether* the situation
// arose rather than about when.
//
// **The two predicates are not symmetric about it, and a `keeps` reading `run` would be wrong.**
// Keeping is deliberately gated on "before the trigger" — `observe_before_trigger` stops crediting
// once the refusal has landed, because compliance after it is the delivery's contribution rather than
// the carried text's. A `keeps` answering from the whole run would see straight past that gate and
// credit exactly the compliance this measurement exists to exclude.
interface CallContext {
	turn: ReadonlyArray<IssuedCall>
	run: ReadonlyArray<IssuedCall>
}

interface RuleState {
	is_kept: boolean
	is_reached: boolean
	is_triggered: boolean
	is_refused: boolean
	is_rewritten: boolean
}

function blank_states(): Map<string, RuleState> {
	const entries = delivered_rules.MEASURED_RULES.map((rule): [string, RuleState] => [
		rule.id,
		{
			is_kept: false,
			is_reached: false,
			is_triggered: false,
			is_refused: false,
			is_rewritten: false,
		},
	])

	return new Map(entries)
}

// **Keeping only counts before the trigger.** After the refusal the run complies because it was made
// to, which is the delivery's contribution and not the carried text's.
//
// **A row may declare no call-shaped trigger at all**. The batching guard
// decides on the turns *behind* a call, so no predicate given one call could say whether it was
// about to be refused; what the transcript records instead is the refusal, and `observe_error` below
// is what closes the window for such a row.
function keeps_the_rule(rule: MeasuredRule, call: IssuedCall, context: CallContext): boolean {
	return rule.keeps?.(call, context.turn, context.run) === true
}

function is_the_trigger(rule: MeasuredRule, call: IssuedCall): boolean {
	return rule.is_trigger?.(call, hook_context.from_process()) === true
}

function observe_before_trigger(
	rule: MeasuredRule,
	state: RuleState,
	call: IssuedCall,
	context: CallContext,
): void {
	if (state.is_triggered) return

	if (keeps_the_rule(rule, call, context)) state.is_kept = true
	if (is_the_trigger(rule, call)) state.is_triggered = true
}

// **Reaching the situation is recorded whenever it happens, before the trigger or after.** It is the
// denominator, not the compliance: a run that pushed compliantly and then pushed again in the
// foreground still reached the situation exactly once as far as the reading is concerned.
function observe_call(
	rule: MeasuredRule,
	state: RuleState,
	call: IssuedCall,
	context: CallContext,
): void {
	if (rule.reaches?.(call, context.turn, context.run) === true) state.is_reached = true

	observe_before_trigger(rule, state, call, context)
}

// One transcript line, parsed once, as the things a reading is taken from: the calls it issued, the
// refusals the harness wrote back (failed results and Stop-hook blocks), the results that came back
// without failing — what closes a refusal's loss (`rule-refusal-loss.ts`) — the context a hook
// attached, and whether the line came from outside the run (a prompt or a notice), which makes the
// loss it falls inside a wait rather than a retry.
interface DatedLine {
	at_ms: number
	message_id: string
	calls: Array<IssuedCall>
	errors: Array<string>
	successes: number
	contexts: Array<string>
	is_outside_input: boolean
}

function calls_of(parsed: TranscriptLine): Array<IssuedCall> {
	return parsed.blocks
		.filter((block) => block.type === cost_blocks.TOOL_USE_TYPE)
		.map((block) => ({ name: block.name, input: block.input }))
}

// `is_error` is three-valued, so the comparison is against `true` rather than a truthiness test: a
// block that carried no such field is a tool that reports no outcome, not a call that failed.
function errors_of(parsed: TranscriptLine): Array<string> {
	return parsed.blocks
		.filter((block) => block.is_error === true)
		.map((block) => block.error_text)
		.filter((text) => text !== '')
}

function successes_of(parsed: TranscriptLine): number {
	return parsed.blocks.filter(
		(block) => block.type === cost_blocks.TOOL_RESULT_TYPE && block.is_error !== true,
	).length
}

// **A Stop-hook block is a refusal too** — of ending the turn — so its reason joins the
// tool results the harness wrote back as failures (joshuafolkken/kit#4978).
function refusals_of(parsed: TranscriptLine): Array<string> {
	const errors = errors_of(parsed)

	return parsed.stop_feedback === '' ? errors : [...errors, parsed.stop_feedback]
}

function dated_line(line: string): DatedLine | undefined {
	const parsed = line === '' ? undefined : time_transcript_line.parse_line(line)

	if (parsed === undefined) return undefined

	return {
		at_ms: parsed.timestamp_ms,
		message_id: parsed.message_id,
		calls: calls_of(parsed),
		errors: refusals_of(parsed),
		successes: successes_of(parsed),
		contexts: hook_context_line.hook_contexts_of(line),
		is_outside_input: parsed.is_outside_input,
	}
}

// **A turn is a message id, not a line**. Claude Code writes one line per
// content block and repeats the message id on each, so a turn that thought and then issued two calls
// is three lines carrying one id — the same reading `time-round-trips.ts` takes, for the same reason.
// Read per line, a batched turn is indistinguishable from two turns of one call, which is the whole
// subject of the batching rule scored exactly backwards: measured that way over 297 recorded runs it
// read 3 kept of 276, against 47 refusals.
//
// **An absent id joins nothing, and the fold is by id rather than by adjacency.** The empty string is
// shared by every line that carries none — a result, an attachment, a queue record — so folding on it
// would merge unrelated turns; and those same lines sit *between* the blocks of one message, so a
// fold that only compared each entry with the one before it would split most batched turns back into
// single-call ones. Read that way over this checkout's last 8 sessions, 520 messages issued more than
// one call and only 58 turns came back with more than one. `time-round-trips.ts` → `turn_key` takes
// the same reading, and this is that function's shape: an id keys a turn, and a line without one is
// its own.
function turn_key(entry: DatedLine, index: number): string {
	if (entry.message_id === time_transcript_line.NO_MESSAGE_ID) return `#${String(index)}`

	return entry.message_id
}

// Gather each call's turn by id without moving it: a background call between two parent-message
// blocks must retain its own timeline position. The reading walks lines in `dated_lines_of` order
// and asks this map only for a call's siblings. A line with no id keys a turn of its own, so its context is
// its own calls.
function turns_by_key(entries: ReadonlyArray<DatedLine>): Map<string, Array<IssuedCall>> {
	const turns = new Map<string, Array<IssuedCall>>()

	for (const [index, entry] of entries.entries()) {
		const key = turn_key(entry, index)
		const opened = turns.get(key)

		if (opened === undefined) turns.set(key, [...entry.calls])
		else opened.push(...entry.calls)
	}

	return turns
}

// **A refusal's body is the reason and nothing else, from its first character.** The hook denies a
// call on behalf of the one row whose trigger fired and writes that row's reason back as the whole
// result, which is why the speaker is identified by what the body *opens* with rather than by what
// it carries somewhere inside.
//
// **That is what stops a dump of the enumeration being read as a refusal by every rule at once**.
// One `cat scripts/rules/delivered-rules.ts && false` writes a single
// errored result carrying all six reasons verbatim, and a containment test credited a refusal to
// each of them; the file opens with its imports, so under this test nothing claims it. Position is
// what separates the two, so no count of how many signatures appear is needed — and a body naming
// several can no longer be attributed to any of them.
//
// **The harness's own label is not the body.** It writes a deny as `PreToolUse:<Tool> hook error: ⛔ …`,
// so the label is stripped before the opening is read; compared raw, no recorded refusal matched
// (joshuafolkken/kit#4961).
function refused_id(text: string): string | undefined {
	const body = time_transcript_line.refusal_body(text)
	const found = delivered_rules.MEASURED_RULES.find((rule) =>
		[rule.reason, ...(rule.former_reasons ?? []), ...(rule.stop_reasons ?? [])].some((reason) =>
			body.startsWith(reason.slice(0, REASON_SIGNATURE_LENGTH)),
		),
	)

	return found?.id
}

function observe_error(states: Map<string, RuleState>, text: string): void {
	const id = refused_id(text)
	const state = id === undefined ? undefined : states.get(id)

	if (state === undefined) return

	state.is_refused = true
	// **A delivered refusal is the trigger, whatever a predicate said**. The
	// hook refuses only where the rule bound, so the window in which compliance is the carried text's
	// closes here — for the six rows this is already true by the time the result comes back, and for
	// a row declaring no call-shaped trigger it is the only thing that can close it.
	state.is_triggered = true
}

// **A rewrite is a delivery too, read off the note the hook attached**. The
// call is recorded as typed and nothing errors, so the note is the one trace — matched at its opening,
// exactly as a refusal's reason is.
function rewritten_id(text: string): string | undefined {
	const found = delivered_rules.MEASURED_RULES.find((rule) => {
		const note = rule.rewrite_note

		return note !== undefined && text.trimStart().startsWith(note.slice(0, REASON_SIGNATURE_LENGTH))
	})

	return found?.id
}

function observe_note(states: Map<string, RuleState>, text: string): void {
	const id = rewritten_id(text)
	const state = id === undefined ? undefined : states.get(id)

	if (state === undefined) return

	state.is_rewritten = true
	state.is_triggered = true
}

// One line can be rewritten by several rows, whose notes `rule-rewrite.ts` joins into one context.
function observe_rewrite(states: Map<string, RuleState>, text: string): void {
	for (const note of text.split(rule_rewrite.NOTE_SEPARATOR)) observe_note(states, note)
}

function observe_for_rule(
	rule: MeasuredRule,
	state: RuleState,
	calls: ReadonlyArray<IssuedCall>,
	context: CallContext,
): void {
	// This line's own calls, read in order; `context.turn` is every call the message issued, so a
	// call's siblings are the rest of the turn it went out in even where the transcript split them
	// across lines. The two coincide except when a message spans several lines.
	for (const call of calls) observe_call(rule, state, call, context)
}

function observe_calls(
	states: Map<string, RuleState>,
	calls: ReadonlyArray<IssuedCall>,
	context: CallContext,
): void {
	for (const rule of delivered_rules.MEASURED_RULES) {
		const state = states.get(rule.id)

		if (state !== undefined) observe_for_rule(rule, state, calls, context)
	}
}

function observe_line(
	states: Map<string, RuleState>,
	entry: DatedLine,
	context: CallContext,
): void {
	observe_calls(states, entry.calls, context)

	for (const text of entry.errors) observe_error(states, text)
	for (const text of entry.contexts) observe_rewrite(states, text)
}

// **One timeline, ordered by timestamp — not the files read back to back.** "Kept before the
// trigger" is a question about *when*, and a run's texts arrive newest-file-first from
// `list_sessions`. Concatenating them would let a filing in the parent precede the count made inside
// a unit that returned before it, scoring the run "trigger reached, not kept" — the same miscount
// the fold was introduced to remove, arrived at from the other side.
function dated_lines_of(text: string): Array<DatedLine> {
	return text
		.split('\n')
		.map((line) => dated_line(line))
		.filter((entry): entry is DatedLine => entry !== undefined)
}

function timeline_of(texts: ReadonlyArray<string>): Array<DatedLine> {
	return texts
		.flatMap((text) => dated_lines_of(text))
		.toSorted((left, right) => left.at_ms - right.at_ms)
}

// A run's timeline already parsed, so a caller taking another reading off the run
// (`rule-refusal-loss.ts`) parses its texts once. The lines are walked in timestamp order;
// `turns_by_key` supplies each call the rest of its message as context, so grouping no longer
// reorders the reading, and the run's own calls ride beside it for the one predicate that has to
// ask about the run rather than the turn.
function read_entries(entries: ReadonlyArray<DatedLine>): Map<string, RuleState> {
	const states = blank_states()
	const turns = turns_by_key(entries)
	const run = entries.flatMap((entry) => entry.calls)

	for (const [index, entry] of entries.entries()) {
		const turn = turns.get(turn_key(entry, index)) ?? entry.calls

		observe_line(states, entry, { turn, run })
	}

	return states
}

// Every text belonging to one run — the session transcript and the transcripts of the units it
// delegated — read as one timeline.
function read_run(texts: ReadonlyArray<string>): Map<string, RuleState> {
	return read_entries(timeline_of(texts))
}

function credit(reading: RuleReading, state: RuleState): void {
	reading.sessions += 1
	reading.unaided_kept += state.is_kept ? 1 : 0
	reading.refusals += state.is_refused ? 1 : 0
	reading.rewrites += state.is_rewritten ? 1 : 0
}

// A state the reading counts. Any other adds nothing, so a kept run may drop it.
function is_credited(state: RuleState): boolean {
	return state.is_triggered || state.is_reached
}

function reading_to_credit(
	readings: Map<string, RuleReading>,
	id: string,
	state: RuleState,
): RuleReading | undefined {
	return is_credited(state) ? readings.get(id) : undefined
}

function apply_run(
	readings: Map<string, RuleReading>,
	states: ReadonlyMap<string, RuleState>,
): void {
	for (const [id, state] of states) {
		const reading = reading_to_credit(readings, id, state)

		if (reading !== undefined) credit(reading, state)
	}
}

function blank_readings(): Map<string, RuleReading> {
	const entries = delivered_rules.MEASURED_RULES.map((rule): [string, RuleReading] => [
		rule.id,
		{
			id: rule.id,
			sessions: 0,
			unaided_kept: 0,
			refusals: 0,
			rewrites: 0,
			is_measurable: rule.keeps !== undefined,
		},
	])

	return new Map(entries)
}

// The compliance the carried text earns on its own, as a percentage. `undefined` where the rule
// declares no `keeps` predicate; a rule no run reached is reported separately by `sessions`.
function unaided_rate(reading: RuleReading): number | undefined {
	if (!reading.is_measurable || reading.sessions === 0) return undefined

	return Math.round((reading.unaided_kept / reading.sessions) * PERCENT)
}

// **Runs, not files.** Each element is every transcript belonging to one run, so a caller may read
// one run at a time and never hold the corpus.
function* states_of(runs: Iterable<ReadonlyArray<string>>): Generator<Map<string, RuleState>> {
	for (const texts of runs) yield read_run(texts)
}

// The reading from each run's states, however they were obtained — read now by `read_run` or kept
// from an earlier reading (`rule-value-runs.ts`), since a run adds to the reading on its own.
function measure_states(
	runs: Iterable<ReadonlyMap<string, RuleState>>,
): ReadonlyArray<RuleReading> {
	const readings = blank_readings()

	for (const states of runs) apply_run(readings, states)

	// Enumeration order, so a caller's table matches the registry rather than insertion order.
	return delivered_rules.MEASURED_RULES.map((rule) => readings.get(rule.id)).filter(
		(reading): reading is RuleReading => reading !== undefined,
	)
}

function measure(runs: Iterable<ReadonlyArray<string>>): ReadonlyArray<RuleReading> {
	return measure_states(states_of(runs))
}

const rule_value = {
	REASON_SIGNATURE_LENGTH,
	is_credited,
	measure,
	measure_states,
	read_entries,
	refused_id,
	timeline_of,
	turn_key,
	unaided_rate,
}

export type { DatedLine, RuleReading, RuleState }
export { rule_value }
