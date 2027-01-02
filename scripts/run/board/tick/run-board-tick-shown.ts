import { run_board_render_none } from '#scripts/run/board/render/run-board-render-none'
import { run_board_data_received } from '#scripts/run/board/run-board-data-received'
import type { BoardDisplay } from '#scripts/run/board/run-board-display'
import type {
	BoardData,
	BoardGather,
	BoardPorts,
	BoardState,
	Pace,
} from '#scripts/run/board/run-board-state'
import { run_board_timing_frames } from '#scripts/run/board/run-board-timing-frames'
import { run_board_tick_draw, type DrawPorts } from './run-board-tick-draw'

// The half of one `run:board` redraw (`run-board-tick.ts`) that draws what a live board's worker posted:
// the data laid over the reads it was posted beside and the frame over the display it assembled, or the
// frame with no run. It reads and assembles nothing, so a board drawn where it is watched
// (joshuafolkken/kit#9182) runs it as its tick on the round the server received, and a live terminal
// board's worker runs it to draw the board's base off its main thread (joshuafolkken/kit#9216).

const { bounds_of, draw, draw_display, spinner_of, spun_of } = run_board_tick_draw
const { drawn } = run_board_timing_frames

// What a posted round is drawn through: the draw's ports, the round's gather, the moment and the timer.
type ShownPorts = DrawPorts & Pick<BoardPorts, 'gather' | 'now' | 'time_draw'>

// The state the frame is drawn over: what it keeps of the last redraw under the data just taken.
function next_of(
	state: BoardState,
	ports: Pick<BoardPorts, 'time_draw'>,
	data: BoardData,
): BoardState {
	return { ...drawn(ports, 'view', () => run_board_data_received.view_for(state, data)), ...data }
}

// The frame with no run, whose busy sessions' spinners alone turn: it keeps no lane row, sweep, lamp,
// TRACE field or clock colon to redraw over it.
function draw_no_run(state: BoardState, ports: DrawPorts, now_ms: number): BoardState {
	const bounds = bounds_of(ports, now_ms)
	const { theme } = ports
	const spinner = spinner_of(ports)
	const options = { bounds, failure: state, theme, sessions: state.sessions, spinner }
	const lines = run_board_render_none.render_no_run(now_ms, options)
	const spun = spun_of(lines, { ports, now_ms }, bounds.size)

	draw(ports, spun.lines)
	const still = { sweep: undefined, lamps: undefined, traces: undefined, colons: undefined }

	return { ...state, spots: spun.spots, keyed: undefined, ...still }
}

// The frame over the display the worker assembled; with none and no run, the frame with no run; with
// none over a run, `undefined`: that frame is assembled where the run's read is (`run-board-tick.ts`).
function drawn_over(
	state: BoardState,
	display: BoardDisplay | undefined,
	ports: DrawPorts,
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
	ports: ShownPorts,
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
export type { ShownPorts }
