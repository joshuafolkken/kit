import { run_board_cells_ansi } from '#scripts/run/board/run-board-cells-ansi'
import { run_board_frame_loop, type FramePorts } from '#scripts/run/board/run-board-frame-loop'
import type { Layer } from '#scripts/run/board/run-board-layer'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_web_clock } from './run-board-web-clock'

// A browser board in demo mode: the theme host's layer changes each tick, and the page's sleep wakes
// on the display's frames (the fake timers' requestAnimationFrame, about a 60 Hz display).
const { TICK_MS } = run_board_theme_host_state
const SECONDS = 3
const MS_PER_SECOND = 1000
const RUN_MS = SECONDS * MS_PER_SECOND
const SIZE = { rows: 1, columns: 8 }
// A display frame's length: no tick may show later than one past its own start.
const DISPLAY_FRAME_MS = 17

// What the loop drew: the tick each frame showed, the writes among them, and how long after its tick
// began each frame was on the screen.
interface Drawn {
	ticks: Array<number>
	writes: number
	lateness_ms: Array<number>
}

function tick_of(at_ms: number): number {
	return Math.floor(at_ms / TICK_MS)
}

function tick_layer(): Layer {
	return {
		is_decor: false,
		next_change_ms: (now_ms) => (tick_of(now_ms) + 1) * TICK_MS,
		draw: (canvas, at_ms) => {
			run_board_cells_ansi.paint(canvas, String(tick_of(at_ms)))
		},
	}
}

async function draw_in_browser(): Promise<Drawn> {
	const drawn: Drawn = { ticks: [], writes: 0, lateness_ms: [] }
	const ports: FramePorts = {
		now: Date.now,
		sleep: run_board_web_clock.sleep,
		write: () => {
			drawn.writes += 1
		},
		size: () => SIZE,
	}

	function after_frame(at_ms: number): void {
		drawn.ticks.push(tick_of(at_ms))
		drawn.lateness_ms.push(Date.now() - tick_of(at_ms) * TICK_MS)
	}

	const run = run_board_frame_loop.run(
		{ layers: [tick_layer()], until_ms: Date.now() + RUN_MS, is_still: false, after_frame },
		ports,
		run_board_frame_loop.screen_of(),
	)

	await vi.advanceTimersByTimeAsync(RUN_MS + TICK_MS)
	await run

	return drawn
}

// Node has no requestAnimationFrame; the fake timers replace only one that is there.
beforeEach(() => {
	vi.stubGlobal('requestAnimationFrame', () => 0)
	vi.useFakeTimers({
		toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'performance', 'Date'],
	})
	vi.setSystemTime(0)
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

describe('run_board_web_clock.sleep under the frame loop', () => {
	it('draws a demo board once a tick on a display frame, never a frame that repeats the last', async () => {
		const { ticks, writes, lateness_ms } = await draw_in_browser()
		const shown = new Set(ticks)
		const tick_count = RUN_MS / TICK_MS

		expect({ repeated: ticks.length - shown.size, empty: ticks.length - writes }).toEqual({
			repeated: 0,
			empty: 0,
		})
		expect(shown.size / SECONDS).toBeCloseTo(MS_PER_SECOND / TICK_MS, 0)
		expect(Array.from({ length: tick_count }, (_, tick) => shown.has(tick))).not.toContain(false)
		expect(Math.max(...lateness_ms)).toBeLessThan(DISPLAY_FRAME_MS)
	})
})

// The display's frame measured from the frames' own timestamps (the fake timers' frames, `FAKE_FRAME_MS`
// apart): a frame starting half of one before a due moment is the one nearest it.
describe('run_board_web_clock.half_frame_ms', () => {
	const FAKE_FRAME_MS = 16
	const SLEEP_MS = 200

	it('reads half the display’s frame once frames were seen', async () => {
		const slept = run_board_web_clock.sleep(SLEEP_MS)

		await vi.advanceTimersByTimeAsync(SLEEP_MS + FAKE_FRAME_MS)
		await slept

		expect(run_board_web_clock.half_frame_ms()).toBeCloseTo(FAKE_FRAME_MS / 2)
	})

	it('wakes on the first frame within half a frame of its due, never sooner', async () => {
		const woke = { at: NaN }

		async function sleeper(): Promise<void> {
			await run_board_web_clock.sleep(SLEEP_MS)
			woke.at = performance.now()
		}

		const slept = sleeper()

		await vi.advanceTimersByTimeAsync(SLEEP_MS + FAKE_FRAME_MS)
		await slept

		expect(woke.at).toBeGreaterThanOrEqual(SLEEP_MS - run_board_web_clock.half_frame_ms())
		expect(woke.at).toBeLessThan(SLEEP_MS + FAKE_FRAME_MS)
	})
})

// A display of `hz` frames a second: each frame asked for comes on the next refresh, stamped with it.
function display_at(hz: number): (frame: FrameRequestCallback) => number {
	const refresh_ms = MS_PER_SECOND / hz

	return (frame) => {
		const now = performance.now()
		const next = (Math.floor(now / refresh_ms) + 1) * refresh_ms

		setTimeout(() => {
			frame(next)
		}, next - now)

		return 0
	}
}

// The display's frame as the sleep measured it.
function frame_ms(): number {
	return run_board_web_clock.half_frame_ms() * 2
}

// The display's frame on a 120 Hz screen: a gap a late ask spans is no slower display.
describe('run_board_web_clock — the display frame on a 120 Hz screen', () => {
	const FAST_HZ = 120
	const SLOW_HZ = 60
	const CEILING_FRAME_MS = MS_PER_SECOND / SLOW_HZ
	// A draw longer than the 120 Hz display's frame, so the next frame is asked for after one passed.
	const DRAW_MS = 10
	const DRAWS = 100

	async function draw_slowly(left: number): Promise<void> {
		if (left === 0) return
		await run_board_web_clock.sleep(CEILING_FRAME_MS - DRAW_MS)
		await new Promise<void>((resolve) => setTimeout(resolve, DRAW_MS))
		await draw_slowly(left - 1)
	}

	it('keeps the display’s frame while each draw runs past it at a ceiling of 60', async () => {
		vi.stubGlobal('requestAnimationFrame', display_at(FAST_HZ))
		const measured = run_board_web_clock.sleep(CEILING_FRAME_MS)

		await vi.advanceTimersByTimeAsync(CEILING_FRAME_MS * 2)
		await measured
		const drawn = draw_slowly(DRAWS)

		await vi.advanceTimersByTimeAsync(DRAWS * CEILING_FRAME_MS * 2)
		await drawn

		expect(frame_ms()).toBeCloseTo(MS_PER_SECOND / FAST_HZ)
	})

	it('reaches a slower display from the frames it shows back to back', async () => {
		vi.stubGlobal('requestAnimationFrame', display_at(FAST_HZ))
		const fast = run_board_web_clock.sleep(CEILING_FRAME_MS)

		await vi.advanceTimersByTimeAsync(CEILING_FRAME_MS * 2)
		await fast

		expect(frame_ms()).toBeCloseTo(MS_PER_SECOND / FAST_HZ)
		vi.stubGlobal('requestAnimationFrame', display_at(SLOW_HZ))
		const slow = run_board_web_clock.sleep(MS_PER_SECOND)

		await vi.advanceTimersByTimeAsync(MS_PER_SECOND * 2)
		await slow

		expect(frame_ms()).toBeCloseTo(MS_PER_SECOND / SLOW_HZ)
	})
})
