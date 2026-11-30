import { describe, expect, it } from 'vitest'
import { run_board_fresh_reads } from './run-board-fresh-reads'
import { run_board_state } from './run-board-state'

// What a board that has read nothing yet holds: no lane idle, no title or label known — the board's
// fresh state starts from these very values.

describe('run_board_fresh_reads', () => {
	it('holds no idle lane and no known title or label', () => {
		expect(run_board_fresh_reads.NO_IDLE.size).toBe(0)
		expect(run_board_fresh_reads.NO_KNOWN.titles.size).toBe(0)
		expect(run_board_fresh_reads.NO_KNOWN.labels.size).toBe(0)
	})

	it('is what a fresh board knows', () => {
		expect(run_board_state.FRESH_DATA.known).toBe(run_board_fresh_reads.NO_KNOWN)
	})
})
