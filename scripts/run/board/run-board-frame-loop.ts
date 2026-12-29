import { poll } from '#scripts/lib/poll'
import { run_board_cells, type Cells } from './run-board-cells'
import { run_board_cells_ansi } from './run-board-cells-ansi'
import { run_board_cells_diff } from './run-board-cells-diff'
import { run_board_control_characters } from './run-board-control-characters'
import type { TerminalSize } from './run-board-fit'
import { run_board_frame_pace } from './run-board-frame-pace'
import type { Layer } from './run-board-layer'
import { run_board_screen } from './run-board-screen'
import type { BoardPorts } from './run-board-state'
import { run_board_switch_mark } from './run-board-switch-mark'
import { run_board_timing_frames } from './run-board-timing-frames'

const { CSI } = run_board_control_characters

// The frames of a live `run:board` between redraws (joshuafolkken/kit#8826): every layer composed onto
// one canvas and the cells that changed since the last frame written in one synchronized write, at the
// first moment a layer changes. A frame that took longer to compose than `THIN_AFTER_MS` leaves its decor
// layers where they were for the next frame, so a slow terminal drops their steps, never the spinners'.

// The screen a live board draws on: the redraw's text, its cells once painted, and the cells on the
// terminal — none until a frame is written over a cleared screen.
interface FrameScreen {
	base: string
	base_cells: Cells | undefined
	front: Cells | undefined
}

// The layers of one second, until when, whether they change at all, and what runs after each frame.
interface FrameRun {
	layers: ReadonlyArray<Layer>
	until_ms: number
	is_still: boolean
	after_frame?: ((at_ms: number) => void) | undefined
	// joshuafolkken/kit#9087: run once a frame is composed and before it is written, so the sounds of the
	// events it shows are rendered before the write and start right after it.
	before_write?: ((at_ms: number) => void) | undefined
	// joshuafolkken/kit#8917: false once the layers no longer show what the board shows (a theme switched
	// in demo mode); the second ends within a check, before another frame, so the redraw comes at once.
	is_current?: (() => boolean) | undefined
	// A sleep that a redraw asked for ends at once (`run-board-repaint.ts` → `asked_of`), so a key's
	// switch is seen without waiting for the next check.
	asked?: ((slept: Promise<void>) => Promise<void>) | undefined
}

type FramePorts = Pick<
	BoardPorts,
	'now' | 'sleep' | 'write' | 'write_drawn' | 'time_draw' | 'time_wake' | 'size' | 'drained'
>

// The moment the next frame is planned from (`planned_from`), the moment the last frame's decor was drawn
// at, whether it ran over its budget, and the moment the next frame was woken for.
interface FrameClock {
	last_ms: number
	decor_ms: number | undefined
	is_thin: boolean
	due_ms: number
	// How long the last frame's layers took to compose.
	compose_ms: number
}

const { cells_of, is_current, copy, renew_styles } = run_board_cells
const { MIN_FRAME_MS, lost_frames, paced } = run_board_frame_pace
// joshuafolkken/kit#8917: a frame composed slower than one theme tick thins the next one's decor; it
// matches the theme layers' step, so a frame slower than a refresh but within a tick freezes none of them.
const THIN_AFTER_MS = 50
// How often a second that a switch can end checks for one, at most (joshuafolkken/kit#8917).
const CHECK_MS = 50
const DEFAULT_SIZE: TerminalSize = { rows: 24, columns: 80 }
const CLEAR = `${CSI}H${CSI}2J`
// Counts a frame's bytes wherever the board runs — a browser has no `Buffer` (joshuafolkken/kit#9182).
const ENCODER = new TextEncoder()

function screen_of(base = ''): FrameScreen {
	return { base, base_cells: undefined, front: undefined }
}

// A new redraw as the base every frame is drawn on; the screen is unchanged until the next frame.
function set_base(screen: FrameScreen, text: string): void {
	screen.base = text
	screen.base_cells = undefined
}

function size_of(ports: Pick<BoardPorts, 'size'>): TerminalSize {
	return ports.size?.() ?? DEFAULT_SIZE
}

// The cells on the terminal for `size`: a cleared screen, and the bytes that clear it, where they are
// unknown, another size, or of a style table started afresh more than once since.
function front_of(screen: FrameScreen, size: TerminalSize): { front: Cells; prefix: string } {
	if (is_current(screen.front, size)) return { front: screen.front, prefix: '' }
	screen.front = cells_of(size)

	return { front: screen.front, prefix: CLEAR }
}

// The canvas written over the terminal's cells: only what changed, in one synchronized write; the bytes
// written, none where nothing changed.
function write_frame(ports: FramePorts, screen: FrameScreen, canvas: Cells): number {
	const { front, prefix } = front_of(screen, canvas)
	const bytes = prefix + run_board_cells_diff.diff(canvas, front)

	if (bytes === '') return 0
	const write = ports.write_drawn ?? ports.write
	const text = run_board_screen.synced(bytes)

	write(text)

	return ENCODER.encode(text).length
}

// A blank canvas for a frame, the style table started afresh first where it is half taken: between
// frames no grid being drawn holds an id, and the screen's front and base are re-encoded, so the frame
// writes only what changed, as it would have.
function canvas_of(ports: FramePorts, screen: FrameScreen): Cells {
	renew_styles([screen.front, screen.base_cells])

	return cells_of(size_of(ports))
}

function compose(
	layers: ReadonlyArray<Layer>,
	canvas: Cells,
	at_ms: number,
	decor_ms: number,
): void {
	for (const layer of layers) layer.draw(canvas, layer.is_decor ? decor_ms : at_ms)
}

// The moment the next frame is planned from, a frame drawn at `at_ms` having been due at `due_ms`: the
// due moment where its lateness cost no frame, so a timer's jitter never adds up across frames paced at
// the ceiling — measured from when each ran, a frame a hair late would push every one after it until
// one dropped; else the moment it ran, so a stall starts the pace again from there and no frame is
// drawn sooner than a ceiling's frame after it.
function planned_from(due_ms: number, at_ms: number): number {
	return lost_frames(at_ms - due_ms) === 0 ? due_ms : at_ms
}

// The ms `work` took: the clock read after it less the clock read before it.
function spent(ports: Pick<FramePorts, 'now'>, work: () => void): number {
	const start_ms = ports.now()

	work()

	return ports.now() - start_ms
}

// One frame at the moment it was woken for, or now where that has passed, timed as a turn where
// `--timing` times draws; a thin frame draws its decor at the moment the last was drawn at. Its span is
// counted for demo mode's stat row. A browser's sleep wakes on the display frame nearest its due, up to
// half a refresh early (`run-board-web-clock.ts`): drawn at the earlier clock that frame would show the
// last frame again and leave the change it woke for to one more frame. Its span is `spent` on the clock
// itself, never measured from `at_ms`, which an early wake puts ahead of the clock.
function frame(
	frame_run: FrameRun,
	ports: FramePorts,
	screen: FrameScreen,
	clock: FrameClock,
): void {
	const at_ms = Math.max(ports.now(), clock.due_ms)
	const decor_ms = clock.is_thin ? (clock.decor_ms ?? at_ms) : at_ms
	const frame_ms = spent(ports, () => {
		run_board_timing_frames.drawn(ports, 'turn', () => {
			const canvas = canvas_of(ports, screen)

			clock.compose_ms = spent(ports, () => {
				compose(frame_run.layers, canvas, at_ms, decor_ms)
			})
			frame_run.before_write?.(at_ms)
			run_board_timing_frames.framed(clock.compose_ms, write_frame(ports, screen, canvas))
		})
	})

	run_board_timing_frames.spanned(at_ms, frame_ms)
	run_board_switch_mark.framed(frame_ms, clock.compose_ms)
	clock.is_thin = frame_ms > THIN_AFTER_MS
	clock.decor_ms = decor_ms
	clock.last_ms = planned_from(clock.due_ms, at_ms)
	frame_run.after_frame?.(at_ms)
}

// The first moment a layer changes after the last frame was made — a change the last frame's write ran
// past is due at once, not skipped (joshuafolkken/kit#8950) — no sooner than a refresh after the last
// frame and no later than `until_ms`.
function wake_of(frame_run: FrameRun, last_ms: number): number {
	const { layers, until_ms } = frame_run
	const next_ms = Math.min(until_ms, ...layers.map((layer) => layer.next_change_ms(last_ms)))

	return Math.min(until_ms, paced(next_ms, last_ms))
}

// Sleeps from `now_ms` until `due_ms`, or until a redraw is asked for (`FrameRun.asked`), handing the
// wake's due and actual time to the ports that time wakes (joshuafolkken/kit#8902); the time it woke at.
async function sleep_until(
	ports: FramePorts,
	frame_run: FrameRun,
	now_ms: number,
	due_ms: number,
): Promise<number> {
	const slept = ports.sleep(Math.max(0, due_ms - now_ms))

	await (frame_run.asked === undefined ? slept : frame_run.asked(slept))
	const woke_ms = ports.now()

	ports.time_wake?.(Math.max(due_ms, now_ms), woke_ms)

	return woke_ms
}

// The second is over: its end reached, or the board shows another look than its layers draw.
function is_over(frame_run: FrameRun, ports: FramePorts): boolean {
	return ports.now() >= frame_run.until_ms || frame_run.is_current?.() === false
}

// The wake for `wake_ms`, no later than the next check where the second can end early on a switch.
// No check comes within `CHECK_MS` before the wake: a browser's sleep takes the first display frame
// near its due, so a check that close could take the frame the wake would draw on and show the
// change a refresh late; a display that refreshes at least every `CHECK_MS` shows one between them.
// The switch is still seen within `CHECK_MS` of the sleep's start, by the check or by the wake.
function checked_wake(frame_run: FrameRun, now_ms: number, wake_ms: number): number {
	if (frame_run.is_current === undefined || wake_ms - now_ms <= CHECK_MS) return wake_ms

	return Math.min(now_ms + CHECK_MS, wake_ms - CHECK_MS)
}

// Whether a wake draws: the change it waited for reached, before `until_ms`, the moment it is drawn
// at being the one it was woken for where it came early. A check before the change draws nothing —
// that frame would show the last again and hold the change back a refresh — and neither does a wake
// for the second's end, which the next second's first frame draws over its new base.
function is_change(frame_run: FrameRun, at_ms: number, change_ms: number): boolean {
	return at_ms >= change_ms && at_ms < frame_run.until_ms
}

// Waits for the terminal to take the last frame, then draws the next where a layer changed before
// `until_ms`.
async function next_frame(
	frame_run: FrameRun,
	ports: FramePorts,
	screen: FrameScreen,
	clock: FrameClock,
): Promise<void> {
	const now_ms = ports.now()
	const change_ms = wake_of(frame_run, clock.last_ms)
	const due_ms = checked_wake(frame_run, now_ms, change_ms)

	clock.due_ms = due_ms
	const woke_ms = await sleep_until(ports, frame_run, now_ms, due_ms)

	// Past the due moment itself, not the wake's start: a frame that ran over its next one's is late too.
	run_board_timing_frames.woken(woke_ms, woke_ms - due_ms)
	await ports.drained?.()
	if (is_over(frame_run, ports)) return

	if (is_change(frame_run, Math.max(ports.now(), due_ms), change_ms)) {
		frame(frame_run, ports, screen, clock)
	}
}

// A still frame waits out its second, checking for a switch where one can end it.
async function wait_still(frame_run: FrameRun, ports: FramePorts): Promise<void> {
	await poll.poll_until(() => is_over(frame_run, ports), {
		attempts: Infinity,
		interval_ms: 0,
		sleeper: async () => {
			const now_ms = ports.now()

			await sleep_until(
				ports,
				frame_run,
				now_ms,
				checked_wake(frame_run, now_ms, frame_run.until_ms),
			)
		},
	})
}

// The first frame, then a frame at each change until `until_ms`; a still frame just waits.
async function run(frame_run: FrameRun, ports: FramePorts, screen: FrameScreen): Promise<void> {
	const start_ms = ports.now()
	const clock: FrameClock = {
		last_ms: start_ms,
		decor_ms: undefined,
		is_thin: false,
		due_ms: start_ms,
		compose_ms: 0,
	}

	frame(frame_run, ports, screen, clock)

	if (frame_run.is_still) {
		await wait_still(frame_run, ports)

		return
	}

	await poll.poll_until(() => is_over(frame_run, ports), {
		attempts: Infinity,
		interval_ms: 0,
		sleeper: async () => {
			await next_frame(frame_run, ports, screen, clock)
		},
	})
}

// The base's cells for `size`, painted once per redraw, size and style table.
function base_cells(screen: FrameScreen, size: TerminalSize): Cells {
	if (is_current(screen.base_cells, size)) return screen.base_cells
	screen.base_cells = cells_of(size)
	run_board_cells_ansi.paint(screen.base_cells, screen.base)

	return screen.base_cells
}

// The redraw, under every other layer; it changes only with the next redraw.
function base_layer(screen: FrameScreen): Layer {
	return {
		is_decor: false,
		next_change_ms: () => Infinity,
		draw: (canvas) => {
			copy(base_cells(screen, canvas), canvas)
		},
	}
}

// The screen as the reveal left it: the redraw on the terminal.
function revealed(screen: FrameScreen, text: string, size: TerminalSize): void {
	set_base(screen, text)
	screen.front = cells_of(size)
	copy(base_cells(screen, size), screen.front)
}

const run_board_frame_loop = {
	CHECK_MS,
	MIN_FRAME_MS,
	THIN_AFTER_MS,
	base_layer,
	revealed,
	run,
	screen_of,
	set_base,
}

export { run_board_frame_loop }
export type { FramePorts, FrameRun, FrameScreen }
