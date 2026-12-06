// One live `run:board` frame's cost under `--timing` (joshuafolkken/kit#8917): the time its layers took
// to compose onto the canvas and the bytes written for it, each frame the frame loop draws, said as the
// most and the average of the frames drawn while the board was up. The frame loop hands each frame in
// through `framed`; only a board under `--timing` collects them. Each measure is kept as a running count,
// sum and most, never as the frames themselves, so a board timed for days holds no more than one timed
// for a second.
//
// Demo mode's stat row reads the same frames live, with no `--timing`: every frame's span — compose, what
// runs before the write and the write — goes through `spanned` into a window of a second, and the row
// says the last whole window, so what it says changes once a second and asks no frame of its own.

import { run_board_frame_pace } from './run-board-frame-pace'
import type { BoardPorts, DrawKind } from './run-board-state'

type Row = [string, string]

// One measure's running sum and most over the frames drawn so far.
interface Aggregate {
	sum: number
	most: number
}

// The frames drawn so far: how many, their compose time in ms and the bytes written for them.
interface FrameStats {
	count: number
	compose_ms: Aggregate
	bytes: Aggregate
}

// Runs `draw`, timed where the ports time draws. It stands here, with nothing of `--timing`'s probes
// beside it, so the frame loop — which runs in a browser too (joshuafolkken/kit#9182) — times a draw
// without them.
function drawn<T>(ports: Pick<BoardPorts, 'time_draw'>, kind: DrawKind, draw: () => T): T {
	return ports.time_draw === undefined ? draw() : ports.time_draw(kind, draw)
}

const COMPOSE_ROW = 'frame compose'
const BYTES_ROW = 'frame bytes'
const { MS_PER_SECOND, ceiling_fps, least_frame_ms, lost_frames } = run_board_frame_pace
// The window the live rate is read over.
const WINDOW_MS = 1000
// What the stat row says before a whole window was drawn.
const NO_RATE = '-- fps · frame -- ms'

// One window of frames: when it opened, how many frames it holds, their span in ms and the frames their
// lateness cost.
interface LiveWindow {
	start_ms: number
	count: number
	frame_ms: Aggregate
	lost: number
}

// The window frames are counted into and the last whole one as the stat row says it.
const live: { window?: LiveWindow | undefined; text: string } = { text: NO_RATE }

// A browser display's frame (`display_frame`), none on a terminal.
const screen = { display_ms: 0 }

// The least time between two frames the screen can show: the ceiling's in force, or a browser display's
// frame where that is longer. A frame the display could never have shown is no lost frame, and the most
// the board can draw is what the display shows.
function screen_frame_ms(): number {
	return Math.max(least_frame_ms(), screen.display_ms)
}

// The frames being collected, from when a board under `--timing` takes its screen until its report.
const collecting: { stats?: FrameStats | undefined } = {}

// Neither a compose time nor a frame's bytes is below 0, so 0 is the most of none.
function empty(): Aggregate {
	return { sum: 0, most: 0 }
}

// No frame drawn yet.
function fresh(): FrameStats {
	return { count: 0, compose_ms: empty(), bytes: empty() }
}

function add(aggregate: Aggregate, value: number): void {
	aggregate.sum += value
	aggregate.most = Math.max(aggregate.most, value)
}

// One frame's compose time and the bytes written for it, collected where a board is timed.
function framed(compose_ms: number, bytes: number): void {
	const { stats } = collecting

	if (stats === undefined) return
	stats.count += 1
	add(stats.compose_ms, compose_ms)
	add(stats.bytes, bytes)
}

// Every frame from here on collected into the stats returned.
function watch(): FrameStats {
	const stats = fresh()

	collecting.stats = stats

	return stats
}

function stop(): void {
	collecting.stats = undefined
}

// The compose time in ms to a tenth and the bytes written, each its max and average; none where no frame
// was drawn.
function rows(stats: FrameStats): Array<Row> {
	const { count, compose_ms, bytes } = stats
	const counted = `(n ${String(count)})`

	if (count === 0) return []

	return [
		[
			COMPOSE_ROW,
			`max ${compose_ms.most.toFixed(1)} · average ${(compose_ms.sum / count).toFixed(1)} ${counted}`,
		],
		[
			BYTES_ROW,
			`max ${String(bytes.most)} B · average ${String(Math.round(bytes.sum / count))} B ${counted}`,
		],
	]
}

function opened(at_ms: number): LiveWindow {
	return { start_ms: at_ms, count: 0, frame_ms: empty(), lost: 0 }
}

// The frames' average span and the longest; none where no frame was drawn.
function span_text(window: LiveWindow): string {
	const { count, frame_ms } = window

	if (count === 0) return 'frame -- ms'

	return `frame ${(frame_ms.sum / count).toFixed(1)} ms (max ${frame_ms.most.toFixed(1)})`
}

// A whole window as the stat row says it: the rate the board kept — the most a board draws less the
// frames its lateness cost, so one drawing only on change reads at the most unless it fell behind — then
// the frames it drew a second, the frames its lateness cost on their own, and the frames' span.
function rate_text(window: LiveWindow, elapsed_ms: number): string {
	const most = Math.min(ceiling_fps(), Math.round(MS_PER_SECOND / screen_frame_ms()))
	const fps = Math.max(0, most - window.lost)
	const per_second = Math.round((window.count * MS_PER_SECOND) / elapsed_ms)

	return `${String(fps)} fps · ${String(per_second)} drawn · ${String(window.lost)} lost · ${span_text(window)}`
}

// The window open at `at_ms`, a frame's moment or a read's: the open one, or a new one once that is a
// second old — then said — or the clock ran back behind it.
function window_at(at_ms: number): LiveWindow {
	const window = live.window ?? opened(at_ms)
	const elapsed_ms = at_ms - window.start_ms
	const is_open = elapsed_ms >= 0 && elapsed_ms < WINDOW_MS

	if (elapsed_ms >= WINDOW_MS) live.text = rate_text(window, elapsed_ms)
	live.window = is_open ? window : opened(at_ms)

	return live.window
}

// One frame made at `at_ms` and the ms it took, from its compose to its write: counted on every live
// board, since demo mode's stat row can be asked for at any moment.
function spanned(at_ms: number, frame_ms: number): void {
	const window = window_at(at_ms)

	window.count += 1
	add(window.frame_ms, frame_ms)
}

// One wake of the frame loop at `woke_ms`, `late_ms` past the moment its frame was due: the frames that
// cost count in the window the wake falls in, whether or not a frame is drawn on it — a stall past its
// second's end draws none.
function woken(woke_ms: number, late_ms: number): void {
	window_at(woke_ms).lost += lost_frames(late_ms, screen_frame_ms())
}

// joshuafolkken/kit#9182: a browser's display frame, measured by the page's sleep
// (`run-board-web-clock.ts`); the live rate counts against it where it is longer than the ceiling's.
// The terminal board never sets it.
function display_frame(frame_ms: number): void {
	screen.display_ms = frame_ms
}

// The last whole window's frame rate and frame span, as demo mode's stat row says them; read at
// `now_ms`, the open window is said first where it is a second old, so a redraw says the second before it.
function live_text(now_ms?: number): string {
	if (now_ms !== undefined) window_at(now_ms)

	return live.text
}

// No window open and none said, as before the board's first frame; for a test, since the window is
// module state.
function reset_live(): void {
	live.window = undefined
	live.text = NO_RATE
	screen.display_ms = 0
}

const run_board_timing_frames = {
	BYTES_ROW,
	COMPOSE_ROW,
	display_frame,
	drawn,
	framed,
	fresh,
	live_text,
	reset_live,
	rows,
	spanned,
	stop,
	watch,
	woken,
}

export { run_board_timing_frames }
export type { FrameStats }
