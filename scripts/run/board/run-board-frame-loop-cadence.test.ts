import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_cells_ansi } from './run-board-cells-ansi'
import { run_board_frame_loop, type FramePorts, type FrameScreen } from './run-board-frame-loop'
import { run_board_layer, type Layer } from './run-board-layer'
import { run_board_repaint } from './run-board-repaint'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_web_clock } from './run-board-web-clock'

// The frame loop's cadence with nothing touched, in a browser and on a terminal: a frame for each
// moment the picture changes and one as each second starts on its new base — none at or past the
// second's end, none that shows the last frame again. The board's seconds end on the clock's whole
// seconds and a layer changes on its own steps from its own origin, so a second's end falls between
// two steps, as a demo board's does. A live board can always be switched, so its loop checks for one.

const { TICK_MS } = run_board_theme_host_state
const { base_layer, run, screen_of, set_base } = run_board_frame_loop
const MS_PER_SECOND = 1000
const SECONDS = 4
// Off the second's grid and the step's, so neither lines up with the other.
const START_MS = 1_000_337
const SIZE = { rows: 1, columns: 16 }
// Spreads one display frame's jitter over the range (the golden ratio's fraction, a low-discrepancy
// sequence), so a jittered display wakes early and late in turn.
const SPREAD = 0.618034
const BOTH_WAYS = 2

// A display: its refresh, how far each frame's start strays from it, and how long after its start a
// frame's callbacks run.
interface Display {
	name: string
	period_ms: number
	jitter_ms: number
	lag_ms: number
}

const DISPLAYS: ReadonlyArray<Display> = [
	{ name: '60 Hz', period_ms: MS_PER_SECOND / 60, jitter_ms: 0, lag_ms: 0 },
	{ name: '120 Hz', period_ms: MS_PER_SECOND / 120, jitter_ms: 0, lag_ms: 0 },
	{ name: 'jittered 60 Hz', period_ms: MS_PER_SECOND / 60, jitter_ms: 4, lag_ms: 1 },
	{ name: 'jittered 120 Hz', period_ms: MS_PER_SECOND / 120, jitter_ms: 2, lag_ms: 1 },
]

// One frame: its moment and whether it wrote anything — a frame that wrote nothing showed the last.
interface Drawn {
	at_ms: number
	is_written: boolean
}

// One second: when it started and ends, how often its picture changes, and its frames.
interface Second {
	start_ms: number
	until_ms: number
	changes: number
	frames: Array<Drawn>
}

function tick_of(at_ms: number): number {
	return Math.floor((at_ms - START_MS) / TICK_MS)
}

// A layer stepping each tick from the board's start, showing its tick over the base.
function tick_layer(): Layer {
	return {
		is_decor: true,
		next_change_ms: (now_ms) => START_MS + (tick_of(now_ms) + 1) * TICK_MS,
		draw: (canvas, at_ms) => {
			run_board_cells_ansi.paint(canvas, String(tick_of(at_ms)))
		},
	}
}

// How many times `layer` changes after `start_ms` and before `until_ms`.
function changes_of(layer: Layer, start_ms: number, until_ms: number): number {
	const next_ms = layer.next_change_ms(start_ms)

	return next_ms < until_ms ? 1 + changes_of(layer, next_ms, until_ms) : 0
}

// A display whose frames start on its refresh, strayed by up to its jitter, the page's
// requestAnimationFrame handing each callback its frame's start.
function stub_display(display: Display): void {
	vi.stubGlobal('requestAnimationFrame', (on_frame: (at: number) => void) => {
		const now = performance.now()
		const index = Math.floor(now / display.period_ms) + 1
		const stray = ((index * SPREAD) % 1) * BOTH_WAYS - 1
		const at = index * display.period_ms + stray * display.jitter_ms

		setTimeout(
			() => {
				on_frame(at)
			},
			Math.ceil(Math.max(at, now) + display.lag_ms - now),
		)

		return 0
	})
}

// A terminal's sleep: a timer, which fires at or after its due.
async function timer_sleep(ms: number): Promise<void> {
	await new Promise<void>((resolve) => {
		setTimeout(resolve, ms)
	})
}

// One second drawn on `screen` over a base of its own, as the live board's redraw gives each.
async function second_of(
	ports: FramePorts & { is_written: boolean },
	screen: FrameScreen,
	layer: Layer,
): Promise<Second> {
	const start_ms = Date.now()
	const until_ms = run_board_layer.boundary_after(start_ms, MS_PER_SECOND)
	const second: Second = { start_ms, until_ms, changes: 0, frames: [] }

	second.changes = changes_of(layer, start_ms, until_ms)
	set_base(screen, String(until_ms))
	await run(
		{
			layers: [base_layer(screen), layer],
			until_ms,
			is_still: false,
			before_write: () => {
				ports.is_written = false
			},
			after_frame: (at_ms) => second.frames.push({ at_ms, is_written: ports.is_written }),
			is_current: run_board_repaint.current_of(run_board_repaint.repaint_of()),
		},
		ports,
		screen,
	)

	return second
}

// `left` seconds drawn one after another, as the live board draws them.
async function seconds_of(
	ports: FramePorts & { is_written: boolean },
	screen: FrameScreen,
	left: number,
): Promise<Array<Second>> {
	if (left === 0) return []
	const second = await second_of(ports, screen, tick_layer())

	return [second, ...(await seconds_of(ports, screen, left - 1))]
}

// `SECONDS` seconds drawn with nothing touched, sleeping through `sleep`.
async function drawn_with(sleep: FramePorts['sleep']): Promise<Array<Second>> {
	const ports = {
		is_written: false,
		now: Date.now,
		sleep,
		write: () => {
			ports.is_written = true
		},
		size: () => SIZE,
	}
	const drawn = seconds_of(ports, screen_of(), SECONDS)

	await vi.advanceTimersByTimeAsync((SECONDS + 1) * MS_PER_SECOND)

	return await drawn
}

// What each second broke: its frames at or past its end, its frames that showed the last again, and
// its frames beyond one a change and one at its start.
function broken(seconds: ReadonlyArray<Second>): Array<Record<string, number>> {
	return seconds.map(({ until_ms, changes, frames }) => ({
		over: frames.filter(({ at_ms }) => at_ms >= until_ms).length,
		repeated: frames.filter(({ is_written }) => !is_written).length,
		extra: Math.max(0, frames.length - (changes + 1)),
	}))
}

const KEPT = Array.from({ length: SECONDS }, () => ({ over: 0, repeated: 0, extra: 0 }))

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
	vi.setSystemTime(START_MS)
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

describe('run_board_frame_loop cadence with nothing touched', () => {
	it.each(DISPLAYS)(
		'draws each change once in a browser on a $name display, none at the second end',
		async (display) => {
			stub_display(display)

			expect(broken(await drawn_with(run_board_web_clock.sleep))).toEqual(KEPT)
		},
	)

	it('draws each change once on a terminal, none at the second end', async () => {
		expect(broken(await drawn_with(timer_sleep))).toEqual(KEPT)
	})
})
