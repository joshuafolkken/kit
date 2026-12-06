import { describe, expect, it } from 'vitest'
import { run_board_theme_host_tube } from './run-board-theme-host-tube'

// The picture tube's easing, which the themes' own openings and endings read through the API.

const { eased } = run_board_theme_host_tube
const HALF = 0.5

describe('run_board_theme_host_tube.eased', () => {
	it('eases from 0 to 1, kept to them', () => {
		expect([-1, 0, HALF, 1, 2].map((share) => eased(share))).toStrictEqual([0, 0, HALF, 1, 1])
	})
})
