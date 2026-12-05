import { afterEach, describe, expect, it } from 'vitest'
import { run_board_frame_pace } from './run-board-frame-pace'

// joshuafolkken/kit#9200: the most frames a second a live board draws, and the whole frames a late wake
// cost — none for a timer's jitter under one frame. The ceiling is `JOSH_BOARD_MAX_FPS` (125 unset),
// stepped live by demo mode's `c` and the served page's menu (`set_max_fps`).

const {
	CEILING_FPS,
	MAX_FPS,
	MIN_FRAME_MS,
	ceiling_fps,
	least_frame_ms,
	lost_frames,
	max_fps,
	paced,
	set_max_fps,
} = run_board_frame_pace
const DISPLAY_FPS = 60
const FRACTIONAL_FPS = 59.94
const GRAIN_PAST = 0.0005

afterEach(() => {
	set_max_fps()
})

describe('run_board_frame_pace — the configured ceiling', () => {
	it('caps the rate at 125 frames a second, a frame each eight milliseconds, unset', () => {
		expect([MAX_FPS, MIN_FRAME_MS, CEILING_FPS]).toStrictEqual([125, 8, 125])
	})

	it('costs a late wake the whole frames it ran over, none under one frame', () => {
		expect([0, 3, 7, 8, 15, 16, 500].map((late_ms) => lost_frames(late_ms))).toStrictEqual([
			0, 0, 0, 1, 1, 2, 62,
		])
	})

	it('costs a late wake by a longer frame where the screen shows frames less often', () => {
		expect(lost_frames(40, 20)).toBe(2)
	})

	it('costs an early wake nothing', () => {
		expect(lost_frames(-40)).toBe(0)
	})
})

describe('run_board_frame_pace.set_max_fps — the ceiling in force', () => {
	it('holds a stepped ceiling for every pace read after it, the configured ones kept', () => {
		set_max_fps(DISPLAY_FPS)

		expect([max_fps(), ceiling_fps(), least_frame_ms()]).toStrictEqual([60, 60, 1000 / 60])
		expect(lost_frames(1000 / 60)).toBe(1)
		expect([MAX_FPS, MIN_FRAME_MS]).toStrictEqual([125, 8])
	})

	it('keeps a fraction in the frame time, the whole frames a second rounded down', () => {
		set_max_fps(FRACTIONAL_FPS)

		expect(ceiling_fps()).toBe(59)
		expect(least_frame_ms()).toBeCloseTo(1000 / FRACTIONAL_FPS)
	})

	it('goes back to the configured ceiling where none is given', () => {
		set_max_fps(20)
		set_max_fps()

		expect(max_fps()).toBe(MAX_FPS)
	})
})

describe('run_board_frame_pace.paced', () => {
	it('draws a change no sooner than a frame after the last', () => {
		expect(paced(100, 96)).toBe(104)
	})

	it('draws a change at its own moment once a frame has passed', () => {
		expect(paced(100, 80)).toBe(100)
	})

	it('draws a change at its own moment when the floor passes it by no more than the clock grain', () => {
		expect(paced(100, 100 - MIN_FRAME_MS + GRAIN_PAST)).toBe(100)
	})
})
