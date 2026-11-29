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

const COMPOSE_ROW = 'frame compose'
const BYTES_ROW = 'frame bytes'
// The window the live rate is read over, and the ms a frame rate is counted per.
const WINDOW_MS = 1000
const MS_PER_SECOND = 1000
// What the stat row says before a whole window was drawn.
const NO_RATE = '-- fps · frame -- ms'
// What it says of a whole window no frame was drawn in.
const NO_FRAME = '0 fps · frame -- ms'

// One window of frames: when it opened, how many frames it holds and their span in ms.
interface LiveWindow {
	start_ms: number
	count: number
	frame_ms: Aggregate
}

// The window frames are counted into and the last whole one as the stat row says it.
const live: { window?: LiveWindow | undefined; text: string } = { text: NO_RATE }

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
	return { start_ms: at_ms, count: 0, frame_ms: empty() }
}

// A whole window as the stat row says it: the frames a second, their average span and the longest.
function rate_text(window: LiveWindow, elapsed_ms: number): string {
	const { count, frame_ms } = window
	const fps = Math.round((count * MS_PER_SECOND) / elapsed_ms)

	if (count === 0) return NO_FRAME
	const average = (frame_ms.sum / count).toFixed(1)

	return `${String(fps)} fps · frame ${average} ms (max ${frame_ms.most.toFixed(1)})`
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

// The last whole window's frame rate and frame span, as demo mode's stat row says them; read at
// `now_ms`, the open window is said first where it is a second old, so a redraw says the second before it.
function live_text(now_ms?: number): string {
	if (now_ms !== undefined) window_at(now_ms)

	return live.text
}

const run_board_timing_frames = {
	BYTES_ROW,
	COMPOSE_ROW,
	framed,
	fresh,
	live_text,
	rows,
	spanned,
	stop,
	watch,
}

export { run_board_timing_frames }
export type { FrameStats }
