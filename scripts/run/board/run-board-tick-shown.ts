import { run_board_data_received } from './run-board-data-received'
import type { BoardDisplay } from './run-board-display'
import { run_board_render_none } from './run-board-render-none'
import type { BoardData, BoardGather, BoardPorts, BoardState, Pace } from './run-board-state'
import { run_board_tick_draw } from './run-board-tick-draw'
import { run_board_timing_frames } from './run-board-timing-frames'

// The half of one `run:board` redraw (`run-board-tick.ts`) that draws what a live board's worker posted:
// the data laid over the reads it was posted beside and the frame over the display it assembled, or the
// frame with no run. It reads and assembles nothing, so a board drawn where it is watched
// (joshuafolkken/kit#9182) runs it as its tick on the round the server received, the code a terminal
// board draws a posted round with.

const { bounds_of, draw, draw_display } = run_board_tick_draw
const { drawn } = run_board_timing_frames

// The state the frame is drawn over: what it keeps of the last redraw under the data just taken.
function next_of(state: BoardState, ports: BoardPorts, data: BoardData): BoardState {
	return { ...drawn(ports, 'view', () => run_board_data_received.view_for(state, data)), ...data }
}

// The frame with no run, which keeps no spinner, sweep, lamp, TRACE field or clock colon to redraw over it.
function draw_no_run(state: BoardState, ports: BoardPorts, now_ms: number): BoardState {
	const options = { bounds: bounds_of(ports, now_ms), failure: state, theme: ports.theme }

	draw(ports, run_board_render_none.render_no_run(now_ms, options))
	const still = { sweep: undefined, lamps: undefined, traces: undefined, colons: undefined }

	return { ...state, spots: [], ...still }
}

// The frame over the display the worker assembled; with none and no run, the frame with no run; with
// none over a run, `undefined`: that frame is assembled where the run's read is (`run-board-tick.ts`).
function drawn_over(
	state: BoardState,
	display: BoardDisplay | undefined,
	ports: BoardPorts,
	now_ms: number,
): BoardState | undefined {
	if (display !== undefined) return draw_display(state, display, { ports, now_ms })
	// No run, no lamp panel: a themed board's theme has nothing to lay out by, so it draws in no theme.
	if (state.local === undefined) return draw_no_run(state, ports.plain_ports ?? ports, now_ms)

	return undefined
}

// One redraw of a posted round: a round with no posted data, or a run with no display, keeps the frame
// on screen as it is.
async function tick(
	state: BoardState,
	ports: BoardPorts,
	pace: Pace = 'background',
): Promise<BoardState> {
	const { display, data, ...read }: BoardGather = await ports.gather(pace)
	if (data === undefined) return state
	// Taken after the read, as the terminal's redraw takes it.
	const now_ms = ports.now()
	const next = next_of(state, ports, run_board_data_received.received(data, read))

	return drawn(ports, 'tick', () => drawn_over(next, display, ports, now_ms) ?? next)
}

const run_board_tick_shown = { drawn_over, next_of, tick }

export { run_board_tick_shown }
