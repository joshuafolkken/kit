import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_cells_ansi } from './run-board-cells-ansi'
import { run_board_frame_loop, type FramePorts } from './run-board-frame-loop'
import type { Layer } from './run-board-layer'
import { run_board_theme_host_state } from './run-board-theme-host-state'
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
