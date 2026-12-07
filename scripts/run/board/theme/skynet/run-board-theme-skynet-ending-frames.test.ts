import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_ending_frames } from './run-board-theme-skynet-ending-frames'

// The shutdown's frames before the collapse, one a film frame: hatch, roll, shear or clean.

const { FRAMES, look_of, shift_at } = run_board_theme_skynet_ending_frames

describe('run_board_theme_skynet_ending_frames', () => {
	it('opens on a rolled, sheared frame, then three hatch frames', () => {
		expect(look_of(0)).toStrictEqual({ roll: 0.22, shift: { fourth: 0.115, sixth: -0.029 } })
		expect([2, 3, 4].map((frame) => look_of(frame).hatch)).toStrictEqual([true, true, true])
	})

	it('reads a frame past the table as clean', () => {
		expect(look_of(FRAMES.length)).toStrictEqual({})
		expect(look_of(5)).toStrictEqual({})
	})

	it('counts the frames read', () => {
		expect(FRAMES).toHaveLength(47)
	})

	it('moves each sixth of the rows by its own share, a sixth not named not at all', () => {
		const look = look_of(0)

		expect(shift_at(look, 0, 24)).toBe(0)
		expect(shift_at(look, 12, 24)).toBe(0.115)
		expect(shift_at(look, 23, 24)).toBe(-0.029)
		expect(shift_at({}, 12, 24)).toBe(0)
	})
})
