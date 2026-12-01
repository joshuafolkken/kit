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
