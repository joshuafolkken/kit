import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_travel } from './run-board-sound-flux-travel'
import { run_board_sound_shape } from './run-board-sound-shape'

// The NOTICE's two stretches of the k7u pass: its run-up up to the jump, the jump through its tail.

const { k7_build, k7_jump } = run_board_sound_flux_travel
const { SAMPLE_RATE } = run_board_sound_shape
const MS_PER_SECOND = 1000

describe('run_board_sound_flux_travel', () => {
	it('cuts the run-up to the length asked, ending on the jump', () => {
		const build = k7_build(2000)

		expect(build).toHaveLength((2000 * SAMPLE_RATE) / MS_PER_SECOND)
		expect(build.some((value) => value !== 0)).toBe(true)
	})

	it('plays the jump at the peak it is given', () => {
		expect(k7_jump(0.22).peak).toBe(0.22)
	})
}, 60_000)
