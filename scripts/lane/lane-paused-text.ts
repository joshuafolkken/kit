import { figure_format } from '#scripts/lib/figure-format'

// The one wording every reader names a paused lane in, apart from the lane state it is read off
// (`lane-state.ts` re-exports it), so a board drawn away from the machine (joshuafolkken/kit#9182)
// writes it in its own local time.

/** `paused since 01:28 by lane:pause` — the one wording every reader names a paused lane in. */
function paused_text(since_ms: number, changed_by: string): string {
	return `paused since ${figure_format.minute_of(since_ms)} by ${changed_by}`
}

const lane_paused_text = { paused_text }

export { lane_paused_text }
