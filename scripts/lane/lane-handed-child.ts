import { issue_cite } from '#scripts/issue/issue-cite'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_handoff_opening } from '#scripts/run/handoff/run-handoff-opening'
import { PROCESS_ALIVE, PROCESS_NONE, type ProcessTrace } from '#scripts/run/liveness/run-liveness'
import { lane_process_table, type ProcessTable } from './lane-process-table'
import { lane_process_trace } from './lane-process-trace'

// **A `run:handoff` child is found by its own command line** (joshuafolkken/kit#9230). Its prompt ends
// with the brief, so `process_pattern`'s end anchor never matches it; before its first edit its lane
// read vacant, and `lane:launch` closed the lane under it. The process is read, not a record: the
// hold does not exist before `run:entry`, and a record outlives the child.
//
// **A pattern apart from `process_pattern`**, which the reaper also kills by: this one only refuses.

const KEYWORDS = ['fullrun', 'halfrun', 'prrun'] as const
const LANE_KEYWORDS = `(${KEYWORDS.join('|')})`
const PROMPT_GAP = '[[:space:]]+'
// `ps` writes a line feed as `\012`; `pgrep` matches the line feed itself.
const TABLE_PROMPT_GAP = String.raw`(\\012|[[:space:]])+`
// The table is matched by `RegExp`, which has no POSIX classes.
const POSIX_SPACE = '[:space:]'
// The words before the first bare `#N`, the one issue a hand-off claims (`run-handoff-tree.ts`);
// `owner/repo#N` is one of them.
const LINE_WORDS = '([^#[:space:]][^[:space:]]* )*'
// The command takes a bare number too, and its flags, with their values, anywhere after the keyword.
const COMMAND_WORDS = '(--(brief-file|wip) [^[:space:]]+ |[^#0-9[:space:]][^[:space:]]* )*'
// Anchored at `node` running the josh script, so a command a brief quotes never matches.
const JOSH_COMMAND = '^([^[:space:]]*/)?node (-[^[:space:]]* )*[^[:space:]]*josh(-ready[.]ts|[.]js)'

// The child's prompt, or the `run:handoff` command still opening the lane for it.
function pattern_of(issue: string, keywords = LANE_KEYWORDS, gap = PROMPT_GAP): string {
	issue_number_shape.require_issue_number(issue)

	const cite = issue_cite.plain_for('program', issue)
	const prompt = `${keywords} ${LINE_WORDS}${cite}( [^[:space:]]+)*${gap}${run_handoff_opening.OPENING}`
	const command = `${JOSH_COMMAND} run:handoff ${keywords} ${COMMAND_WORDS}#?${issue}([[:space:]]|$)`

	return `(${prompt}|${command})`
}

interface HandedRun {
	keyword: string
	started_ms: number
}

// The first start of the processes in `rows` that run `issue` under `keyword`; `Infinity` for none.
function first_start(rows: ProcessTable, issue: string, keyword: string): number {
	const pattern = pattern_of(issue, keyword, TABLE_PROMPT_GAP)
	const matched = lane_process_table
		.probes_of(rows)
		.matching(pattern.replaceAll(POSIX_SPACE, String.raw`\s`))
	const starts = rows.filter((row) => matched.includes(row.pid))

	return Math.min(...starts.map((row) => lane_process_table.started_ms_of(row)))
}

/**
 * The keyword `issue`'s handed-off child runs under and when it started, read off `rows`, or
 * `undefined` when none is alive or its start does not read. A reader that polls asks the `ps`
 * snapshot it already holds, not a `pgrep` per issue (joshuafolkken/kit#9263).
 */
function run_in(rows: ProcessTable, issue: string): HandedRun | undefined {
	return KEYWORDS.map((keyword) => ({
		keyword,
		started_ms: first_start(rows, issue, keyword),
	})).find((run) => Number.isFinite(run.started_ms))
}

function trace(issue: string): ProcessTrace {
	return lane_process_trace.trace_of(pattern_of(issue))
}

/** Why `issue` cannot be launched beside its handed-off child, or `undefined` when none is alive. */
function reason_of(issue: string): string | undefined {
	const found = trace(issue)

	if (found === PROCESS_NONE) return undefined

	return found === PROCESS_ALIVE
		? 'its handed-off run is starting or running'
		: 'whether its handed-off run is alive could not be read'
}

/** `reason_of`, with the reason kept on the run's event stream. */
async function refusal(issue: string): Promise<string | undefined> {
	const reason = reason_of(issue)

	if (reason === undefined) return undefined

	const cite = issue_cite.plain_for('program', issue)

	await run_event_stream_emit.emit(
		run_event_stream.EVENT_KIND.NOTE,
		`${cite} not launched: ${reason}`,
	)

	return reason
}

const lane_handed_child = { refusal, run_in, trace }

export { lane_handed_child }
export type { HandedRun }
