import {
	run_board_base,
	type BaseMessage,
	type BaseParameters,
	type ParametersMessage,
} from './run-board-base'
import { run_board_demo_footer } from './run-board-demo-footer'
import { run_board_frame_loop } from './run-board-frame-loop'
import { run_board_repaint, type Repaint } from './run-board-repaint'
import type { BoardPorts, BoardState, Tick } from './run-board-state'
import { run_board_timing_frames } from './run-board-timing-frames'

// joshuafolkken/kit#9182: the tick a browser's board steps by (`BoardPorts.tick`): the second its server
// drew (`run-board-serve-base.ts`), not one read and drawn here. Each call says the params the ports
// draw at — sent only where they changed — and writes the latest base the server sent, through the
// ports it was drawn for, with the places the browser turns and types on between seconds. It never
// waits on a second: a base that has not arrived yet leaves the last one drawn, and the base arriving
// asks the board for a redraw (`take`), which ends its second at once (`run-board-repaint.ts`). Only a
// change of layout — a size, a fold, a theme, a look — waits, at most `LAYOUT_WAIT_MS`, for the base
// drawn at it, so a frame of the old layout never shows under the new one; demo mode's stat row
// changing alone waits for nothing.

// How long a layout change waits for its base, and how long the first tick waits for the first one.
const LAYOUT_WAIT_MS = 300
const FIRST_WAIT_MS = 3000

// Where the params go: the socket to the server.
type Send = (message: ParametersMessage) => void

interface WebTickState {
	send: Send
	latest: BaseMessage | undefined
	seq: number
	said: string | undefined
	layout: string | undefined
	repaint: Repaint | undefined
	// The wait for the base answering `seq`, while one waits.
	answered: (() => void) | undefined
}

// The browser's tick and what the socket hands each base it receives to.
interface WebTick {
	tick: Tick
	take: (message: BaseMessage) => void
	// Asks the board for a redraw — the pane resized — which says its params again where they changed.
	redraw: () => void
	// Says the params again, changed or not — to a server the socket reconnected to — and redraws.
	again: () => void
}

// The params `ports` draw at, as `run-board-tick-draw.ts` reads them.
type Pane = Pick<BaseParameters, 'columns' | 'rows' | 'folded' | 'sound'>

function switches_of(ports: BoardPorts): Pick<Pane, 'folded' | 'sound'> {
	return { folded: [...(ports.folded?.() ?? [])], sound: ports.sound?.() ?? true }
}

// The pane, the folds and the sound switch the ports read.
function pane_of(ports: BoardPorts): Pane {
	const size = ports.size?.() ?? run_board_frame_loop.DEFAULT_SIZE

	return { columns: size.columns, rows: size.rows, ...switches_of(ports) }
}

function parameters_of(ports: BoardPorts): BaseParameters {
	const demo = run_board_demo_footer.shown_of(ports.theme_run)

	return run_board_base.parameters_in({
		...pane_of(ports),
		theme: ports.theme,
		icons: ports.icons,
		plain: ports.plain_ports === undefined,
		demo,
		stat: demo === undefined ? undefined : run_board_timing_frames.live_text(ports.now()),
	})
}

// Whether the base answering the params said last arrived.
function is_answered(state: WebTickState): boolean {
	return state.latest !== undefined && state.latest.seq >= state.seq
}

// The wait for the base answering the params said last, cut at `wait_ms`.
async function answer(state: WebTickState, ports: BoardPorts, wait_ms: number): Promise<void> {
	if (is_answered(state)) return
	const arrived = new Promise<void>((resolve) => {
		state.answered = resolve
	})

	await Promise.race([arrived, ports.sleep(wait_ms)])
}

// The params said where they changed; a layout change waits for its base.
async function said(state: WebTickState, ports: BoardPorts): Promise<void> {
	const parameters = parameters_of(ports)
	const text = JSON.stringify(parameters)

	if (text === state.said) return
	state.said = text
	state.seq += 1
	state.send({ type: run_board_base.PARAMS_KIND, seq: state.seq, ...parameters })
	const layout = JSON.stringify({ ...parameters, stat: undefined })

	if (layout === state.layout) return
	state.layout = layout
	await answer(state, ports, state.latest === undefined ? FIRST_WAIT_MS : LAYOUT_WAIT_MS)
}

// The base written as the tick wrote it — through the plain ports where its frame was drawn in no
// theme — its cue sounded first, once, and its click spans kept.
function cued(state: WebTickState, ports: BoardPorts, base: BaseMessage): void {
	if (base.cue === undefined) return
	ports.cue?.(base.cue)
	state.latest = { ...base, cue: undefined }
}

function written(state: WebTickState, ports: BoardPorts, base: BaseMessage): void {
	cued(state, ports, base)
	if (ports.hits !== undefined) ports.hits.current = base.hits
	const target = base.plain ? (ports.plain_ports ?? ports) : ports

	target.write(base.text)
}

// The state the board turns and types on until the next second, as the tick would have left it.
function state_of(state: BoardState, base: BaseMessage): BoardState {
	const { spots, lamps, colons, keyed, alert_level, dated_clocks } = base
	const typing = { seen: undefined, lines: base.typing.lines, done_ms: base.typing.done_ms }

	return { ...state, spots, lamps, colons, keyed, alert_level, dated_clocks, typing }
}

async function ticked(
	state: WebTickState,
	board: BoardState,
	ports: BoardPorts,
): Promise<BoardState> {
	state.repaint = ports.repaint
	await said(state, ports)
	const base = state.latest

	if (base === undefined) return board
	written(state, ports, base)

	return state_of(board, base)
}

// A base received: kept as the latest, a tick waiting on it let go, and the board asked to redraw.
function took(state: WebTickState, message: BaseMessage): void {
	state.latest = message
	if (is_answered(state)) state.answered?.()
	run_board_repaint.request(state.repaint)
}

function web_tick_of(send: Send): WebTick {
	const state: WebTickState = {
		send,
		latest: undefined,
		seq: 0,
		said: undefined,
		layout: undefined,
		repaint: undefined,
		answered: undefined,
	}

	return {
		tick: async (board, ports) => await ticked(state, board, ports),
		take: (message) => {
			took(state, message)
		},
		redraw: () => {
			run_board_repaint.request(state.repaint)
		},
		again: () => {
			state.said = undefined
			state.layout = undefined
			run_board_repaint.request(state.repaint)
		},
	}
}

const run_board_web_tick = { FIRST_WAIT_MS, LAYOUT_WAIT_MS, parameters_of, web_tick_of }

export { run_board_web_tick }
export type { Send, WebTick }
