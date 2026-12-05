import { describe, expect, it } from 'vitest'
import { run_board_phases } from './run-board-phases'

// The phases a lane child passes, in order, a launched child investigating until a record says more.

describe('run_board_phases', () => {
	it('lists the phases from the first a child is in to the failed one last', () => {
		expect(run_board_phases.PHASES[0]).toBe(run_board_phases.LAUNCHED_PHASE)
		expect(run_board_phases.PHASES.at(-1)).toBe('failed')
	})

	it('orders the implementation before the ship and the review before the report', () => {
		const { PHASES } = run_board_phases

		expect(PHASES.indexOf('implement')).toBeLessThan(PHASES.indexOf('ship'))
		expect(PHASES.indexOf('review')).toBeLessThan(PHASES.indexOf('report'))
		expect(new Set(PHASES).size).toBe(PHASES.length)
	})
})

// joshuafolkken/kit#9428: `run:chain`'s gate and review before the ship launch are not the ship's own.
describe('run_board_phases.is_pre_ship', () => {
	const { is_pre_ship } = run_board_phases

	it('reads a gate or review with no ship since the last implement as before the ship', () => {
		expect(is_pre_ship(['implement', 'gate'])).toBe(true)
		expect(is_pre_ship(['implement', 'gate', 'review'])).toBe(true)
		expect(is_pre_ship(['gate'])).toBe(true)
		expect(is_pre_ship(['ship', 'failed', 'implement', 'review'])).toBe(true)
	})

	it('reads the ship’s own gate and review, and any other phase, as not before the ship', () => {
		expect(is_pre_ship(['implement', 'review', 'ship', 'review'])).toBe(false)
		expect(is_pre_ship(['implement', 'ship', 'sync', 'gate'])).toBe(false)
		expect(is_pre_ship(['implement'])).toBe(false)
		expect(is_pre_ship([])).toBe(false)
	})
})
