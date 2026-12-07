import { describe, expect, it } from 'vitest'
import { run_board_single_row } from './run-board-single-row'
import { run_board_wire_fixture } from './wire/run-board-wire-fixture'

// Which rows `🏠 runs` draws and the command each runs, read off the laid-out plan: a single run's row
// names its own command, a single run's own board its run's, an earlier run's lane none.

const { row_of } = run_board_wire_fixture
const SINGLE = row_of(1)
const OTHER = row_of(2)
const LAYOUT = { singles: [{ name: 'fullrun', row: SINGLE }] }

describe('run_board_single_row', () => {
	it("finds a single run's row by the row itself", () => {
		expect(run_board_single_row.is_single_row(SINGLE, LAYOUT)).toBe(true)
		expect(run_board_single_row.is_single_row(OTHER, LAYOUT)).toBe(false)
		expect(run_board_single_row.is_single_row(SINGLE, undefined)).toBe(false)
	})

	it("names a single run's row by its own command, any other by the board's run", () => {
		const run = { layout: LAYOUT, run_name: 'kickoff' }

		expect(run_board_single_row.single_name_of(SINGLE, run)).toBe('fullrun')
		expect(run_board_single_row.single_name_of(OTHER, run)).toBe('kickoff')
	})

	it("names no command for an earlier run's lane", () => {
		const earlier = { ...SINGLE, is_earlier: true }

		expect(
			run_board_single_row.single_name_of(earlier, { layout: LAYOUT, run_name: 'kickoff' }),
		).toBeUndefined()
	})
})
