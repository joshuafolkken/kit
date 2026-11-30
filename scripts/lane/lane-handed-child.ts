import { issue_cite } from '#scripts/issue/issue-cite'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_handoff_opening } from '#scripts/run/handoff/run-handoff-opening'
import { PROCESS_ALIVE, PROCESS_NONE, type ProcessTrace } from '#scripts/run/run-liveness'
import { lane_process_trace } from './lane-process-trace'

// **A `run:handoff` child is found by its own command line** (joshuafolkken/kit#9230). Its prompt ends
// with the brief, so `process_pattern`'s end anchor never matches it; before its first edit its lane
// read vacant, and `lane:launch` closed the lane under it. The process is read, not a record: the
// hold does not exist before `run:entry`, and a record outlives the child.
//
// **A pattern apart from `process_pattern`**, which the reaper also kills by: this one only refuses.

const LANE_KEYWORDS = '(fullrun|halfrun|prrun)'
// The words before the first bare `#N`, the one issue a hand-off claims (`run-handoff-tree.ts`);
// `owner/repo#N` is one of them.
const LINE_WORDS = '([^#[:space:]][^[:space:]]* )*'
// The command takes a bare number too, and its flags, with their values, anywhere after the keyword.
const COMMAND_WORDS = '(--(brief-file|wip) [^[:space:]]+ |[^#0-9[:space:]][^[:space:]]* )*'
// Anchored at `node` running the josh script, so a command a brief quotes never matches.
const JOSH_COMMAND = '^([^[:space:]]*/)?node (-[^[:space:]]* )*[^[:space:]]*josh(-ready[.]ts|[.]js)'

// The child's prompt, or the `run:handoff` command still opening the lane for it.
function pattern_of(issue: string): string {
	issue_number_shape.require_issue_number(issue)

	const cite = issue_cite.plain_for('program', issue)
	const prompt = `${LANE_KEYWORDS} ${LINE_WORDS}${cite}( [^[:space:]]+)*[[:space:]]+${run_handoff_opening.OPENING}`
	const command = `${JOSH_COMMAND} run:handoff ${LANE_KEYWORDS} ${COMMAND_WORDS}#?${issue}([[:space:]]|$)`

	return `(${prompt}|${command})`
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

const lane_handed_child = { refusal, trace }

export { lane_handed_child }
