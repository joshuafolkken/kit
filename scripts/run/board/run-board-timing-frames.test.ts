import { launch_timing } from '#scripts/lane/launch-timing'
import { beforeEach, describe, expect, it } from 'vitest'
import { run_board_fixture } from './run-board-fixture'
import { run_board_timing } from './run-board-timing'
import { run_board_timing_frames } from './run-board-timing-frames'

// joshuafolkken/kit#8917: `run:board --timing` says each live frame's compose time and written bytes,
// their max and average over the frames drawn while the board was up.

const { harness } = run_board_fixture
const { BYTES_ROW, COMPOSE_ROW, framed, fresh, rows, stop, watch } = run_board_timing_frames
// More frames than `Math.max` takes as spread arguments: a board timed for hours draws this many.
const MANY_FRAMES = 300_000

beforeEach(() => {
	launch_timing.clear()
	stop()
})

describe('run_board_timing_frames.rows', () => {
	it('says the compose time to a tenth of a ms and the bytes, each its max and average', () => {
		const stats = watch()

		framed(1.25, 3000)
		framed(2, 0)
		framed(0.5, 1001)

		expect(rows(stats)).toStrictEqual([
			[COMPOSE_ROW, 'max 2.0 · average 1.3 (n 3)'],
			[BYTES_ROW, 'max 3000 B · average 1334 B (n 3)'],
		])
	})

	it('says nothing where no frame was drawn', () => {
		expect(rows(fresh())).toStrictEqual([])
	})

	it('says the max and average of a long run, keeping no frame', () => {
		const stats = watch()

		for (let frame = 0; frame < MANY_FRAMES; frame += 1) framed(frame === 0 ? 9 : 1, 1)

		expect(rows(stats)[0]?.[1]).toBe(`max 9.0 · average 1.0 (n ${String(MANY_FRAMES)})`)
		expect(stats.compose_ms).toStrictEqual({ sum: MANY_FRAMES + 8, most: 9 })
	})
})

describe('run_board_timing_frames.framed', () => {
	it('collects only while watched', () => {
		framed(1, 1)
		const stats = watch()

		framed(2, 20)
		stop()
		framed(3, 30)

		expect(stats).toStrictEqual({
			count: 1,
			compose_ms: { sum: 2, most: 2 },
			bytes: { sum: 20, most: 20 },
		})
	})
})

// joshuafolkken/kit#9200: demo mode's stat row says the last whole second's rate and frame span.
const { display_frame, live_text, reset_live, spanned, woken } = run_board_timing_frames
const SPAN_MS = 0.5
const NO_RATE = '-- fps · frame -- ms'
// The configured ceiling's most frames a second and its frame time (`run-board-frame-pace.ts`).
const MOST = 125
const FRAME_MS = 8
const DISPLAY_60_MS = 1000 / 60

// The stat row of a second whose every frame took `SPAN_MS`, `lost` frames cost by its lateness.
function said(fps: number, drawn: number, lost = 0): string {
	return `${String(fps)} fps · ${String(drawn)} drawn · ${String(lost)} lost · frame 0.5 ms (max 0.5)`
}

// A wake at `at_ms`, `late_ms` past its due moment, and the frame drawn on it.
function drawn_at(at_ms: number, late_ms = 0, span_ms = SPAN_MS): void {
	woken(at_ms, late_ms)
	spanned(at_ms, span_ms)
}

// A frame every `step_ms` from 0 up to `until_ms`, each `late_ms` late.
function paced(step_ms: number, until_ms: number, late_ms = 0): void {
	for (let at_ms = 0; at_ms <= until_ms; at_ms += step_ms) drawn_at(at_ms, late_ms)
}

describe('run_board_timing_frames.live_text', () => {
	beforeEach(() => {
		reset_live()
	})

	it('says no rate before a whole second was drawn', () => {
		expect(live_text()).toBe(NO_RATE)
		drawn_at(0)

		expect(live_text(999)).toBe(NO_RATE)
	})

	it('says the second a frame closes, the frame counted in the next', () => {
		paced(100, 1000)

		expect(live_text()).toBe(said(MOST, 10))
	})

	it('says the second a read closes, its drawn rate over the second’s whole length', () => {
		drawn_at(0)
		drawn_at(500)

		expect(live_text(1200)).toBe(said(MOST, 2))
	})

	it('reads a second with no frame and no lateness at the most a board draws', () => {
		live_text(0)

		expect(live_text(1000)).toBe('125 fps · 0 drawn · 0 lost · frame -- ms')
	})

	it('says the average span and the longest', () => {
		drawn_at(0, 0, 1)
		drawn_at(100, 0, 2)
		drawn_at(200, 0, 6)

		expect(live_text(1000)).toBe('125 fps · 3 drawn · 0 lost · frame 3.0 ms (max 6.0)')
	})

	it('opens a new second where the clock ran back, saying none of the old', () => {
		drawn_at(1000)
		drawn_at(500)

		expect(live_text(1499)).toBe(NO_RATE)
		expect(live_text(1500)).toBe(said(MOST, 1))
	})
})

// joshuafolkken/kit#9182: a browser's display frame, longer than the ceiling's, is the most it shows.
describe('run_board_timing_frames.live_text on a browser display', () => {
	beforeEach(() => {
		reset_live()
	})

	it('reads the most at the display’s rate and counts a frame lost by its frame', () => {
		display_frame(DISPLAY_60_MS)
		drawn_at(0, DISPLAY_60_MS)

		expect(live_text(1000)).toBe(said(59, 1, 1))
	})

	it('keeps the ceiling’s most where the display shows frames more often', () => {
		display_frame(FRAME_MS / 2)
		drawn_at(0, FRAME_MS)

		expect(live_text(1000)).toBe(said(MOST - 1, 1, 1))
	})
})

describe('run_board_timing_frames.live_text lateness on a fake clock', () => {
	beforeEach(() => {
		reset_live()
	})

	it('reads an 8 ms pace that is never late at the most', () => {
		paced(FRAME_MS, 1000)

		expect(live_text()).toBe(said(MOST, MOST))
	})

	it('keeps the most through a timer’s jitter under one frame', () => {
		paced(FRAME_MS, 1000, 3)

		expect(live_text()).toBe(said(MOST, MOST))
	})

	it('adds the frames every late wake of a second cost', () => {
		drawn_at(0, 32)
		woken(100, 48)

		expect(live_text(1000)).toBe(said(115, 1, 10))
	})

	it('halves the rate for one 500 ms stall', () => {
		drawn_at(0)
		drawn_at(500, 500)

		expect(live_text(1000)).toBe(said(63, 2, 62))
	})

	it('reads a 2500 ms stall at 0, never below', () => {
		drawn_at(0, 2500)

		expect(live_text(1000)).toBe(said(0, 1, 312))
	})

	it('counts a stall past its second in the second its late wake falls in', () => {
		drawn_at(0)
		drawn_at(1500, 1500)

		expect(live_text()).toBe(said(MOST, 1))
		expect(live_text(2500)).toBe(said(0, 1, 187))
	})
})

describe('run_board_timing.timed frame rows', () => {
	it('prints the frames drawn while the live board was up as it leaves', () => {
		const { ports, frames, leaves } = harness(undefined, [])
		const board = run_board_timing.timed(ports, true, { now: () => 0 })

		board.on_exit(() => 0)
		framed(4, 2048)
		framed(1, 0)
		leaves.at(-1)?.()
		framed(9, 9999)

		expect(frames.at(-1)).toMatch(/frame compose {2,}max 4\.0 · average 2\.5 \(n 2\)/u)
		expect(frames.at(-1)).toMatch(/frame bytes {2,}max 2048 B · average 1024 B \(n 2\)/u)
	})

	it('prints no frame rows where the live board drew no frame', () => {
		const { ports, frames, leaves } = harness(undefined, [])
		const board = run_board_timing.timed(ports, true, { now: () => 0 })

		board.on_exit(() => 0)
		leaves.at(-1)?.()

		expect(frames.at(-1)).not.toContain(COMPOSE_ROW)
	})
})
