import { describe, expect, it } from 'vitest'
import { run_board_frame_pace } from './run-board-frame-pace'

// joshuafolkken/kit#9200: the most frames a second a live board draws, and the whole frames a late wake
// cost — none for a timer's jitter under one frame.

const { CEILING_FPS, MIN_FRAME_MS, lost_frames } = run_board_frame_pace

describe('run_board_frame_pace', () => {
	it('caps the rate at the frames a second one 16 ms frame allows', () => {
		expect([MIN_FRAME_MS, CEILING_FPS]).toStrictEqual([16, 62])
	})

	it('costs a late wake the whole frames it ran over, none under one frame', () => {
		expect([0, 3, 15, 16, 31, 32, 500].map((late_ms) => lost_frames(late_ms))).toStrictEqual([
			0, 0, 0, 1, 1, 2, 31,
		])
	})

	it('costs an early wake nothing', () => {
		expect(lost_frames(-40)).toBe(0)
	})
})
