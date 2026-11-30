import { lane_host_gaps } from '#scripts/lane/lane-host-gaps'
import type { LaneSpan } from '#scripts/lane/lane-net-time'
import type { Span } from '#scripts/lane/lane-spans'

// How long a child has spent on a lane, from spans already read (`run-board-lane-time.ts` reads them
// off the events), so a board drawn where it is watched (joshuafolkken/kit#9182) times its rows without
// the stream.

// A lane time net of the host's stops, and the stops it took out (joshuafolkken/kit#7866).
interface LaneTime {
	elapsed_ms: number
	excluded_ms: number
}

function stretch_of(span: Span, until_ms: number, end_ms: number): LaneSpan {
	const to_ms = Math.min(span.end_ms ?? until_ms, end_ms)

	return { from_ms: span.from_ms, to_ms: Math.max(span.from_ms, to_ms) }
}

// Where `spans` ran up to the row's end: a span nothing took off the lanes runs until the next launch,
// the last one until `end_ms` — now, a pause, or the issue's close.
function stretches_of(spans: ReadonlyArray<Span>, end_ms: number): Array<LaneSpan> {
	return spans.map((span, index) => stretch_of(span, spans[index + 1]?.from_ms ?? end_ms, end_ms))
}

// The time `spans` ran up to the row's end, the host's stops included.
function in_lane_ms(spans: ReadonlyArray<Span>, end_ms: number): number {
	return lane_host_gaps.length_ms(stretches_of(spans, end_ms))
}

/**
 * The time a child ran on a lane up to `ended_ms` — its spans, or from `started_ms` where its launch
 * rolled off the stream and left none — less the host's stops `gaps` inside them, as `josh lane:net`
 * takes them out (`lane-host-gaps.ts`).
 */
function elapsed_of(
	spans: ReadonlyArray<Span>,
	started_ms: number,
	ended_ms: number,
	gaps: ReadonlyArray<LaneSpan> = [],
): LaneTime {
	const stretches =
		spans.length === 0 ? [{ from_ms: started_ms, to_ms: ended_ms }] : stretches_of(spans, ended_ms)
	const excluded_ms = lane_host_gaps.excluded_ms(gaps, stretches)

	return { elapsed_ms: lane_host_gaps.length_ms(stretches) - excluded_ms, excluded_ms }
}

const run_board_lane_elapsed = { elapsed_of, in_lane_ms }

export { run_board_lane_elapsed }
export type { LaneTime }
