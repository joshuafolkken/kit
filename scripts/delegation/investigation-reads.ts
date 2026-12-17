import path from 'node:path'
import { cost_blocks } from '#scripts/cost-runtime/cost-blocks'
import { cost_transcript } from '#scripts/cost-runtime/cost-transcript'
import { capped_print_part } from '#scripts/document/capped-print-part'
import { changed_paths_sync } from '#scripts/git/changed-paths-sync'
import { hook_decision, type GuardRun } from '#scripts/josh/hook-decision'
import { run_scratch_path } from '#scripts/lib/run-scratch-path'
import { time_batch_guard, type GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_bundle_call } from '#scripts/time-runtime/time-bundle-call'
import { time_search_call } from '#scripts/time-runtime/time-search-call'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { time_spans, type Span } from '#scripts/time-runtime/time-spans'
import type { ToolCall } from '#scripts/time-runtime/time-tool-call'
import { delegation_policy } from './delegation-policy'

// How many files a run has read and not edited since its last delegated unit, counted off the
// transcript rather than left to the agent's memory, so the threshold fires again on a second
// accumulation. A delegation clears the set; a read adds to it; an edit exempts its file, as does
// the branch's own change since its merge base, which an earlier session of the run wrote.

const READ_TOOLS: ReadonlySet<string> = new Set(['Read'])
// Both spellings of the subagent tool are in use: `Task` (published) and `Agent` (this harness).
const DELEGATION_TOOLS: ReadonlySet<string> = new Set(['Agent', 'Task'])

// Narrower than `time-bundle-call.ts`'s `READ_COMMANDS`: only commands that print file text count.
const CONTENT_READ_COMMANDS: ReadonlyArray<string> = [
	'bat',
	'cat',
	'head',
	'less',
	'more',
	'nl',
	'sed',
	'tail',
]
const CONTENT_READ_LABELS: ReadonlySet<string> = new Set(
	CONTENT_READ_COMMANDS.map((command) => time_shell.bash_label(command)),
)

const { INVESTIGATOR_AGENT } = delegation_policy

// The route the refusal names, held once so the pre-refusal warning points at the same place.
const DELEGATION_POINTER = '`.claude/skills/workflow-commands/delegation.md`'

// The deny reason is the only text that reaches the model, so it names the count, command and return shape.
const REASON = `⛔ investigation: ${delegation_policy.INVESTIGATION_LIMIT}. ${delegation_policy.INVESTIGATION_STEP} Keep main-line reads to files you will edit; every search turn counts, bar a one-file grep. ${DELEGATION_POINTER}`

interface ReadTally {
	// The files read and not since edited, resolved.
	pending: ReadonlyArray<string>
	// How many entered after the refusal's instant — a second accumulation re-arms the refusal.
	pending_since: number
	// When the last delegated unit closed, or `NEVER_MS` where the window holds none.
	reset_ms: number
	// A refusal older than this can no longer be checked against a delegation.
	window_start_ms: number
	// The search-side `pending` / `pending_since`, reset by a delegation or a successful write.
	searches: number
	searches_since: number
	// Files successfully edited in the window or changed on the branch; a read of one stays in the main
	// line, so it never counts.
	edited: ReadonlySet<string>
	// The checkout every path above resolved against.
	root: string
}

// The run's own instructions are not the Issue's subject and cannot be delegated, so they never count.
// Matched relative to the repository root, so `tools/eval/prompts/x.ts` stays subject code.
const INSTRUCTION_PATHS: ReadonlyArray<string> = ['prompts', '.claude/skills']
const INSTRUCTION_FILES: ReadonlySet<string> = new Set(['CLAUDE.md', 'AGENTS.md', 'GEMINI.md'])

// A tool call carries an absolute `file_path`, a shell line a relative word; resolve so both compare.
// `root` is the call's own checkout (`HookContext.cwd`); the process's is the default only for a caller
// with no call context.
function resolved(target: string, root: string = process.cwd()): string {
	return path.resolve(root, target)
}

// Anchored at the repository root: a checkout under a `prompts` directory must not exempt everything.
function repository_relative(absolute: string, root: string): string {
	return path.relative(root, absolute)
}

function is_instruction_document(target: string, root: string = process.cwd()): boolean {
	const relative = repository_relative(resolved(target, root), root)
	const segments = relative.split(path.sep)

	return (
		INSTRUCTION_FILES.has(segments.at(-1) ?? '') ||
		INSTRUCTION_PATHS.some((prefix) => relative.startsWith(`${prefix}${path.sep}`))
	)
}

// The harness's own session files (backgrounded output, persisted results) cannot be delegated either.
// Only what the harness writes is exempt — the scratchpad holds real subject material and still counts.
const SESSION_TEMP_SEGMENT = /^claude-\d+$/u
// Both halves of `tasks/<id>.output` are required: `tasks/` alone is a common repository directory.
const HARNESS_OUTPUT_DIRECTORY = 'tasks'
const HARNESS_OUTPUT_EXTENSION = '.output'
const FILE_SEGMENT_INDEX = -1
const PARENT_SEGMENT_INDEX = -2

// The state root holds no subject code, so it is exempt whole. It is read per call, not at module
// load, so an importer's partial `cost_transcript` mock does not break loading this module.
function has_state_root(segments: ReadonlyArray<string>, index: number): boolean {
	return cost_transcript.TRANSCRIPT_ROOT.split(path.sep).every(
		(segment, offset) => segments[index + offset] === segment,
	)
}

function is_harness_output(segments: ReadonlyArray<string>): boolean {
	return (
		segments.some((segment) => SESSION_TEMP_SEGMENT.test(segment)) &&
		segments.at(PARENT_SEGMENT_INDEX) === HARNESS_OUTPUT_DIRECTORY &&
		(segments.at(FILE_SEGMENT_INDEX) ?? '').endsWith(HARNESS_OUTPUT_EXTENSION)
	)
}

// Leaving the checkout is a precondition, so no repository file is ever exempted as a session artifact.
function is_outside_repository(absolute: string, root: string): boolean {
	return repository_relative(absolute, root).startsWith('..')
}

function is_session_artifact(target: string, root: string = process.cwd()): boolean {
	const absolute = resolved(target, root)
	const segments = absolute.split(path.sep)

	if (!is_outside_repository(absolute, root)) return false

	return (
		segments.some((_segment, index) => has_state_root(segments, index)) ||
		is_harness_output(segments) ||
		capped_print_part.is_part_file(absolute)
	)
}

function is_subject_file(target: string, root: string = process.cwd()): boolean {
	return (
		!is_instruction_document(target, root) &&
		!is_session_artifact(target, root) &&
		!run_scratch_path.is_run_scratch(target, root)
	)
}

// A glob is a path no edit can name, so it would stay pending forever.
function is_nameable_file(target: string): boolean {
	return !target.includes('*') && !target.includes('?')
}

function is_content_read(label: string): boolean {
	return READ_TOOLS.has(label) || CONTENT_READ_LABELS.has(label)
}

function subject_targets(targets: ReadonlyArray<string>, root: string): ReadonlyArray<string> {
	return targets
		.filter((target) => is_nameable_file(target) && is_subject_file(target, root))
		.map((target) => resolved(target, root))
}

function call_targets(call: GuardedCall, root: string): ReadonlyArray<string> {
	return subject_targets(time_bundle_call.call_facts(call.name, call.input).targets, root)
}

// The closing instant: the refusal it re-arms predates the briefing, and it needs no duration arithmetic.
function delegation_instant(span: Span | undefined): number {
	return span === undefined ? hook_decision.NEVER_MS : span.ended_ms
}

// A failed span changed nothing — notably the guard's own denied read, which the transcript records as
// an errored call. An unknown outcome still counts.
function is_failed_outcome(span: Span): boolean {
	return span.outcome === time_spans.FAILED_OUTCOME
}

// The one source of "this run edited that file", bounded by the window the hook read.
function edited_files(spans: ReadonlyArray<Span>, root: string): Set<string> {
	const written = spans
		.filter((span) => !is_failed_outcome(span))
		.flatMap((span) => subject_targets(span.writes, root))

	return new Set(written)
}

// Records when each file entered, so a second accumulation after a refusal is countable; the first
// entry stands.
function add_all(
	pending: Map<string, number>,
	targets: ReadonlyArray<string>,
	at_ms: number,
): void {
	for (const target of targets) if (!pending.has(target)) pending.set(target, at_ms)
}

// An edited file is filtered before it is added, so a re-read after the edit never counts either.
interface Accumulation {
	// Read files, keyed by resolved path, valued by the instant each entered.
	pending: Map<string, number>
	// Search turns, keyed by message id so a turn's parallel searches count once, valued the same way.
	searches: Map<string, number>
	root: string
}

// A span with no message id is a turn of its own, as in every other turn counter.
function search_turn_key(searches: ReadonlyMap<string, number>, span: Span): string {
	if (span.message_id !== time_spans.NO_MESSAGE_ID) return span.message_id

	return `${time_spans.NO_MESSAGE_ID}#${String(searches.size)}`
}

// A non-recursive `grep` naming one file returns only that file's matching lines: the file is already
// known, so delegating it saves the main line nothing. A recursive or `rg` search is no exemption:
// its targets drop bare directories, so one file beside a directory would leak a sweep.
function is_single_file_search(
	facts: Pick<Span, 'targets' | 'is_file_grep'>,
	root: string,
): boolean {
	const [only, ...rest] = facts.targets

	if (only === undefined || !facts.is_file_grep || rest.length > 0) return false

	// Only a subject file: the run's instructions keep counting, as their search tests pin.
	return is_nameable_file(only) && is_subject_file(only, root)
}

function is_counted_search(facts: Span | ToolCall, root: string): boolean {
	return time_search_call.is_read_only_search(facts) && !is_single_file_search(facts, root)
}

// A successful write ends the streak: searches after it locate the next edit. Every read-only search
// counts except a single-file `grep`.
function apply_search(searches: Map<string, number>, span: Span, root: string): void {
	if (span.is_writing) {
		searches.clear()

		return
	}

	const turn = search_turn_key(searches, span)

	// A search carries no file text but costs a turn, so searches count in turns: parallel ones count once.
	if (is_counted_search(span, root) && !searches.has(turn)) {
		searches.set(turn, span.ended_ms)
	}
}

// A refused dispatch (`investigator-foreground`, `agent-model`) ran no unit, so it resets nothing.
function is_delegation(span: Span): boolean {
	return DELEGATION_TOOLS.has(span.label) && !is_failed_outcome(span)
}

function apply_span(accumulation: Accumulation, span: Span, edited: ReadonlySet<string>): void {
	if (is_failed_outcome(span)) return

	if (is_delegation(span)) {
		accumulation.pending.clear()
		accumulation.searches.clear()

		return
	}

	apply_search(accumulation.searches, span, accumulation.root)

	if (!is_content_read(span.label)) return

	const fresh = subject_targets(span.targets, accumulation.root).filter(
		(target) => !edited.has(target),
	)

	add_all(accumulation.pending, fresh, span.ended_ms)
}

function last_delegation_ms(spans: ReadonlyArray<Span>): number {
	return delegation_instant(spans.findLast((span) => is_delegation(span)))
}

// The window is the tail the hook read; the set clears at every delegation, so the tail suffices.
function pending_after(pending: ReadonlyMap<string, number>, since_ms: number): number {
	return [...pending.values()].filter((at_ms) => at_ms > since_ms).length
}

// `branch_files` (repository-relative) are the branch's own change since its merge base: an earlier
// session of this run wrote them, and a resumed session's transcript holds none of those writes.
function tally_of(
	text: string,
	since_ms: number = hook_decision.NEVER_MS,
	branch_files: ReadonlyArray<string> = [],
	root: string = process.cwd(),
): ReadTally {
	const { spans, started_ms } = time_spans.parse_timeline(text)
	const edited = new Set([...edited_files(spans, root), ...subject_targets(branch_files, root)])
	const accumulation: Accumulation = { pending: new Map(), searches: new Map(), root }

	for (const span of spans) apply_span(accumulation, span, edited)

	return {
		pending: [...accumulation.pending.keys()],
		pending_since: pending_after(accumulation.pending, since_ms),
		reset_ms: last_delegation_ms(spans),
		window_start_ms: started_ms,
		searches: accumulation.searches.size,
		searches_since: pending_after(accumulation.searches, since_ms),
		edited,
		root,
	}
}

// The call grows the count only by a file neither pending nor edited (the same exclusion `apply_span` makes).
function projected_count(
	pending: ReadonlyArray<string>,
	call: GuardedCall,
	edited: ReadonlySet<string> = new Set<string>(),
	root: string = process.cwd(),
): number {
	const added = call_targets(call, root).filter((target) => !edited.has(target))

	return new Set([...pending, ...added]).size
}

// The accumulated count, never the projected one, must reach the boundary — otherwise one bundled
// multi-file read would be refused as a run's first call.
function is_at_threshold(pending_count: number): boolean {
	return pending_count + 1 >= delegation_policy.INVESTIGATION_FILE_THRESHOLD
}

// The search turn that takes the count up to its threshold is the boundary, as above.
function is_at_search_threshold(search_count: number): boolean {
	return search_count + 1 >= delegation_policy.INVESTIGATION_SEARCH_TURN_THRESHOLD
}

// One refusal per accumulation, so a false positive costs one round trip. It re-arms on a later
// delegation, on a refusal older than the window (else a long run falls silent), and on a further
// threshold's worth of reads after it.
function has_cleared_the_disarm(tally: ReadTally, refused_at_ms: number): boolean {
	return tally.reset_ms > refused_at_ms || refused_at_ms < tally.window_start_ms
}

function is_rearmed(tally: ReadTally, refused_at_ms: number): boolean {
	if (refused_at_ms === hook_decision.NEVER_MS || has_cleared_the_disarm(tally, refused_at_ms)) {
		return true
	}

	return is_at_threshold(tally.pending_since) || is_at_search_threshold(tally.searches_since)
}

// A transcript under a session's `subagents/` directory is a delegated unit's.
function is_unit_transcript(transcript: string): boolean {
	return transcript.split(path.sep).includes(cost_transcript.UNIT_DIRECTORY)
}

// `run` is absent in the pure-tally tests, which are the parent's context.
function is_unit_run(run: GuardRun | undefined): boolean {
	return run !== undefined && is_unit_transcript(run.transcript)
}

function is_read_only_command(call: GuardedCall, labels: ReadonlySet<string>): boolean {
	if (call.name !== cost_blocks.BASH_TOOL) return false

	const label = time_shell.bash_label(time_shell.bash_command(call.input))

	return labels.has(label) && time_batch_guard.is_read_only_call(call)
}

// A search is refusable without a subject target: a bare-directory sweep is what this count is for.
function is_search_call(call: GuardedCall, root: string): boolean {
	return is_counted_search(
		time_spans.to_tool_call(call.name, call.input, time_spans.NO_MESSAGE_ID),
		root,
	)
}

// This guard counts reading, so a `Bash` line that also writes is never refused, and neither is a call
// naming no subject file (e.g. only `CLAUDE.md`).
function is_refusable_call(call: GuardedCall, root: string = process.cwd()): boolean {
	if (is_search_call(call, root)) return true
	if (call_targets(call, root).length === 0) return false
	if (READ_TOOLS.has(call.name)) return true

	return is_read_only_command(call, CONTENT_READ_LABELS)
}

// A search call grows the search count by its own turn; a read grows the file count only by a file the
// count does not already hold.
function is_growing_past_threshold(tally: ReadTally, call: GuardedCall): boolean {
	if (is_search_call(call, tally.root)) return is_at_search_threshold(tally.searches)
	if (!is_at_threshold(tally.pending.length)) return false

	return projected_count(tally.pending, call, tally.edited, tally.root) > tally.pending.length
}

function is_blocking(tally: ReadTally, call: GuardedCall, refused_at_ms: number): boolean {
	return is_growing_past_threshold(tally, call) && is_rearmed(tally, refused_at_ms)
}

// The branch diff is a git read, so it is asked only of a call the transcript alone would refuse; more
// edited files can only lower the counts, so a call that passes without it passes with it.
function is_blocking_past_branch(
	text: string,
	call: GuardedCall,
	refused_at_ms: number,
	root: string,
): boolean {
	if (!is_blocking(tally_of(text, refused_at_ms, [], root), call, refused_at_ms)) return false

	const branch_files = changed_paths_sync.read_changed_paths(root)

	return is_blocking(tally_of(text, refused_at_ms, branch_files, root), call, refused_at_ms)
}

function should_block(
	text: string,
	call: GuardedCall,
	refused_at_ms: number,
	run?: GuardRun,
): boolean {
	const root = run?.context.cwd ?? process.cwd()

	// A delegated unit is never refused: the remedy — send the reading to a unit — does not exist inside one.
	if (!is_refusable_call(call, root) || is_unit_run(run)) return false

	return is_blocking_past_branch(text, call, refused_at_ms, root)
}

const investigation_reads = {
	DELEGATION_POINTER,
	DELEGATION_TOOLS,
	INVESTIGATOR_AGENT,
	READ_TOOLS,
	REASON,
	has_cleared_the_disarm,
	is_at_search_threshold,
	is_at_threshold,
	is_instruction_document,
	is_rearmed,
	is_refusable_call,
	is_search_call,
	is_session_artifact,
	is_subject_file,
	is_unit_run,
	projected_count,
	resolved,
	should_block,
	tally_of,
}

export type { ReadTally }
export { investigation_reads }
