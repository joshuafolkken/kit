import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_cells_ansi } from './run-board-cells-ansi'
import { run_board_frame_display_fixture, type Sleeper } from './run-board-frame-display-fixture'
import { run_board_frame_loop, type FramePorts, type FrameScreen } from './run-board-frame-loop'
import { run_board_labels } from './run-board-labels'
import { run_board_layer, type Layer } from './run-board-layer'
import { run_board_repaint } from './run-board-repaint'
import { run_board_theme_host_state } from './theme/host/run-board-theme-host-state'

// The frame loop's cadence with nothing touched, in a browser and on a terminal: a frame for each
// moment the picture changes, on the first screen that can show it, and one as each second starts
// on its new base — none at or past the second's end, none that shows the last frame again. The
// board's seconds end on the clock's whole seconds and a layer changes on its own steps from its own
// origin, so a second's end falls between two steps, as a demo board's does. A live board can always
// be switched, so its loop checks for one.

const { TICK_MS } = run_board_theme_host_state
const { SPINNER_INTERVAL_MS } = run_board_labels
const { base_layer, run, screen_of, set_base, MIN_FRAME_MS } = run_board_frame_loop
const { BOTH_WAYS, DISPLAYS, MS_PER_SECOND, TERMINAL, browser_of } = run_board_frame_display_fixture
const SECONDS = 4
// Off the second's grid and the step's, so neither lines up with the other.
const START_MS = 1_000_337
const SIZE = { rows: 1, columns: 16 }
// A write past a refresh and within a theme tick, so a frame is not thinned.
const SLOW_WRITE_MS = 25
// Puts a theme tick inside the last refresh before each second's end, on the first display.
const SLIVER_ORIGIN_MS = 10

// One frame: its moment, the moment it was shown at, the sleeper's clock once it was written, and
// whether it wrote anything — a frame that wrote nothing showed the last.
interface Drawn {
	at_ms: number
	shown_ms: number
	free_ms: number
	is_written: boolean
}

// One second: when it started and ends, the moments its picture changes, and its frames.
interface Second {
	start_ms: number
	until_ms: number
	changes: Array<number>
	frames: Array<Drawn>
}

// A layer's step, its offset from the board's start, and how long a frame's write takes.
interface Step {
	step: string
	step_ms: number
	origin_ms: number
	write_ms: number
}

// The board one test draws: its ports, screen, stepping layer and sleep.
interface Board {
	ports: FramePorts & { is_written: boolean }
	screen: FrameScreen
	layer: Layer
	sleeper: Sleeper
}

// A layer stepping every `step_ms` from `origin_ms`, showing its step over the base: a theme's tick,
// or in no theme the spinner's, which steps slower than the loop checks for a switch.
function step_layer(step_ms: number, origin_ms: number): Layer {
	function step_of(at_ms: number): number {
		return Math.floor((at_ms - origin_ms) / step_ms)
	}

	return {
		is_decor: true,
		next_change_ms: (now_ms) => origin_ms + (step_of(now_ms) + 1) * step_ms,
		draw: (canvas, at_ms) => {
			run_board_cells_ansi.paint(canvas, String(step_of(at_ms)))
		},
	}
}

// The moments `layer` changes after `start_ms` and before `until_ms`.
function changes_of(layer: Layer, start_ms: number, until_ms: number): Array<number> {
	const next_ms = layer.next_change_ms(start_ms)

	return next_ms < until_ms ? [next_ms, ...changes_of(layer, next_ms, until_ms)] : []
}

// One second drawn on the board's screen over a base of its own, as the live board's redraw gives each.
async function second_of(board: Board): Promise<Second> {
	const { ports, screen, layer, sleeper } = board
	const start_ms = Date.now()
	const until_ms = run_board_layer.boundary_after(start_ms, MS_PER_SECOND)
	const second: Second = {
		start_ms,
		until_ms,
		changes: changes_of(layer, start_ms, until_ms),
		frames: [],
	}

	set_base(screen, String(until_ms))
	await run(
		{
			layers: [base_layer(screen), layer],
			until_ms,
			is_still: false,
			before_write: () => {
				ports.is_written = false
			},
			after_frame: (at_ms) => {
				const { is_written } = ports
				const free_ms = sleeper.clock()

				second.frames.push({ at_ms, shown_ms: sleeper.shown(at_ms), free_ms, is_written })
			},
			is_current: run_board_repaint.current_of(run_board_repaint.repaint_of()),
		},
		ports,
		screen,
	)

	return second
}

// `left` seconds drawn one after another, as the live board draws them.
async function seconds_of(board: Board, left: number): Promise<Array<Second>> {
	if (left === 0) return []
	const second = await second_of(board)

	return [second, ...(await seconds_of(board, left - 1))]
}

// A stepping layer drawn with nothing touched for `SECONDS` seconds and the next one, which draws
// the end of the last; each frame's write takes `write_ms`.
async function drawn_with(sleeper: Sleeper, step: Step): Promise<Array<Second>> {
	const ports = {
		is_written: false,
		now: Date.now,
		sleep: sleeper.sleep,
		write: () => {
			ports.is_written = true
			if (step.write_ms > 0) vi.advanceTimersByTime(step.write_ms)
		},
		size: () => SIZE,
	}
	const layer = step_layer(step.step_ms, START_MS + step.origin_ms)
	const drawn = seconds_of({ ports, screen: screen_of(), layer, sleeper }, SECONDS + 1)

	await vi.advanceTimersByTimeAsync((SECONDS + BOTH_WAYS) * MS_PER_SECOND)

	return await drawn
}

// The frames that can show a change of second `index`: its own, and the next second's first, which
// draws a change shown no sooner than the second's end.
function frames_for(seconds: ReadonlyArray<Second>, index: number): Array<Drawn> {
	return [...(seconds[index]?.frames ?? []), ...(seconds[index + 1]?.frames.slice(0, 1) ?? [])]
}

// The first screen that can show `change_ms`: no sooner than a refresh after the frame before it, and
// once that frame's write let the board go.
function shown_for(frames: ReadonlyArray<Drawn>, change_ms: number, sleeper: Sleeper): number {
	const last = frames.findLast(({ at_ms }) => at_ms < change_ms)
	const due_ms = Math.max(change_ms, (last?.at_ms ?? -Infinity) + MIN_FRAME_MS)

	return sleeper.shown_for(due_ms, last?.free_ms ?? -Infinity)
}

// The changes of second `index` shown on no frame where the first screen that can show it is: missed,
// or shown a refresh late.
function missed_of(seconds: ReadonlyArray<Second>, index: number, sleeper: Sleeper): number {
	const frames = frames_for(seconds, index)
	const shown = new Set(frames.map(({ shown_ms }) => shown_ms))
	const changes = seconds[index]?.changes ?? []

	return changes.filter((change_ms) => !shown.has(shown_for(frames, change_ms, sleeper))).length
}

// What each of the first `SECONDS` seconds broke: its frames at or past its end, its frames that showed
// the last again, its frames beyond one a change and one at its start, and its changes not shown on
// the first screen that can show them.
function broken(seconds: ReadonlyArray<Second>, sleeper: Sleeper): Array<Record<string, number>> {
	return seconds.slice(0, SECONDS).map(({ until_ms, changes, frames }, index) => ({
		over: frames.filter(({ at_ms }) => at_ms >= until_ms).length,
		repeated: frames.filter(({ is_written }) => !is_written).length,
		extra: Math.max(0, frames.length - (changes.length + 1)),
		missed: missed_of(seconds, index, sleeper),
	}))
}

// The changes shown by the next second's first frame, no sooner than their own second's end.
function carried(seconds: ReadonlyArray<Second>, sleeper: Sleeper): number {
	return seconds.slice(0, SECONDS).flatMap(({ changes }, index) => {
		const frames = frames_for(seconds, index)
		const next = seconds[index + 1]?.frames[0]

		return changes.filter((change_ms) => next?.shown_ms === shown_for(frames, change_ms, sleeper))
	}).length
}

// A theme's tick and the no-theme spinner's step, each with a frame drawn at once and one whose
// write ran long enough that the next switch check falls within a refresh of the next step.
const STEPS: ReadonlyArray<Step> = [TICK_MS, SPINNER_INTERVAL_MS].flatMap((step_ms) => [
	{ step: `${String(step_ms)} ms step`, step_ms, origin_ms: 0, write_ms: 0 },
	{
		step: `${String(step_ms)} ms step, slow write`,
		step_ms,
		origin_ms: 0,
		write_ms: SLOW_WRITE_MS,
	},
])
const BROWSER_CASES = DISPLAYS.flatMap((display) => STEPS.map((step) => ({ ...step, display })))
const KEPT = Array.from({ length: SECONDS }, () => ({ over: 0, repeated: 0, extra: 0, missed: 0 }))
const SLIVER: Step = { step: 'sliver', step_ms: TICK_MS, origin_ms: SLIVER_ORIGIN_MS, write_ms: 0 }

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
	vi.setSystemTime(START_MS)
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

describe('run_board_frame_loop cadence with nothing touched', () => {
	it.each(BROWSER_CASES)(
		'draws each $step change once on its first frame in a browser on a $display.name display',
		async ({ display, ...step }) => {
			const sleeper = browser_of(display)

			expect(broken(await drawn_with(sleeper, step), sleeper)).toEqual(KEPT)
		},
	)

	it.each(STEPS)('draws each $step change once at its moment on a terminal', async (step) => {
		expect(broken(await drawn_with(TERMINAL, step), TERMINAL)).toEqual(KEPT)
	})

	it('draws a change in the last refresh before a second ends on the next second first frame', async () => {
		const [display] = DISPLAYS

		if (display === undefined) throw new Error('no display')
		const sleeper = browser_of(display)
		const seconds = await drawn_with(sleeper, SLIVER)

		expect({ broken: broken(seconds, sleeper), carried: carried(seconds, sleeper) }).toEqual({
			broken: KEPT,
			carried: SECONDS,
		})
	})
})
