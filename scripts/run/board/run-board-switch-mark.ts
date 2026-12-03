// The time a theme switch takes to reach the screen, on a terminal and in a browser alike: from the
// key or button that switched the theme (`run-board-theme-keys.ts` → `show`) to the end of the first
// frame written after it (`run-board-frame-loop.ts`), split into that frame's own compose and the rest —
// the wait for the second to end and the redraw over the new look — and, where the board can read its
// thread's CPU time (`run:board --timing`), how much of it the thread ran. A switch's time near its CPU
// time is the board's own work; one far above it is the thread kept waiting by a loaded machine.
// `run:board --timing` says the longest and the median, then the longest few with their parts (`rows`);
// a served board's `?stats` the last one (`listen`). A switch pressed again before its frame is timed
// from the last press.

// One switch's way to the screen, in ms, and the theme it switched to.
interface SwitchFrame {
	theme: string
	ms: number
	frame_ms: number
	compose_ms: number
	cpu_ms: number | undefined
}

interface Pending {
	theme: string
	at_ms: number
	cpu_ms: number | undefined
}

// The switches kept for the report, the latest last; a board switched for hours keeps the latest only.
const KEEP = 256
const LISTED = 5
const ROW = 'switch → frame'
const MIDDLE = 2
const state: {
	pending: Pending | undefined
	frames: Array<SwitchFrame>
	cpu_ms: (() => number) | undefined
	listener: ((frame: SwitchFrame) => void) | undefined
} = { pending: undefined, frames: [], cpu_ms: undefined, listener: undefined }

// The theme switched to `theme` now.
function switched(theme: string): void {
	state.pending = { theme, at_ms: performance.now(), cpu_ms: state.cpu_ms?.() }
}

function cpu_since(pending: Pending): number | undefined {
	const now = state.cpu_ms?.()

	return now === undefined || pending.cpu_ms === undefined ? undefined : now - pending.cpu_ms
}

// A frame written, `frame_ms` after it started, its layers composed in `compose_ms`: the first after a
// switch ends that switch's time.
function framed(frame_ms: number, compose_ms: number): void {
	const { pending } = state

	if (pending === undefined) return
	state.pending = undefined
	const ms = performance.now() - pending.at_ms
	const frame = { theme: pending.theme, ms, frame_ms, compose_ms, cpu_ms: cpu_since(pending) }

	state.frames.push(frame)
	if (state.frames.length > KEEP) state.frames.shift()
	state.listener?.(frame)
}

// The thread's CPU time in ms, read at each switch and its frame; none on a board that cannot read it.
function measure_cpu(cpu_ms: (() => number) | undefined): void {
	state.cpu_ms = cpu_ms
}

// Each switch's frame told to `listener` (a served board's `?stats`).
function listen(listener: ((frame: SwitchFrame) => void) | undefined): void {
	state.listener = listener
}

// A switch as its parts say it: the rest before its frame, that frame's compose and the CPU time.
function parts_of(frame: SwitchFrame): string {
	const cpu = frame.cpu_ms === undefined ? '' : ` · cpu ${frame.cpu_ms.toFixed(1)}`
	const before = frame.ms - frame.frame_ms

	return `before frame ${before.toFixed(1)} · compose ${frame.compose_ms.toFixed(1)}${cpu}`
}

function listed_row(frame: SwitchFrame, index: number): [string, string] {
	return [
		`switch ${String(index + 1)}`,
		`${frame.ms.toFixed(1)} ${frame.theme} · ${parts_of(frame)}`,
	]
}

// The longest switch and the median, how many, then the longest few with their parts; none before a
// switch.
function rows(): Array<[string, string]> {
	const sorted = state.frames.toSorted((first, second) => second.ms - first.ms)
	const [longest] = sorted
	const median = sorted[Math.floor(sorted.length / MIDDLE)]

	if (longest === undefined || median === undefined) return []
	const summary = `max ${longest.ms.toFixed(1)} · median ${median.ms.toFixed(1)}`
	const count = `(n ${String(sorted.length)})`

	return [
		[ROW, `${summary} ${count}`],
		...sorted.slice(0, LISTED).map((frame, index) => listed_row(frame, index)),
	]
}

// No switch pending or kept, as before a board starts; for a test, since the switches are module state.
function reset(): void {
	state.pending = undefined
	state.frames = []
	state.cpu_ms = undefined
	state.listener = undefined
}

const run_board_switch_mark = { ROW, framed, listen, measure_cpu, reset, rows, switched }

export { run_board_switch_mark, type SwitchFrame }
