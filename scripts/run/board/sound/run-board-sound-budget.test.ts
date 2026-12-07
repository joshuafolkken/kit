import { describe, expect, it } from 'vitest'
import { run_board_sound_budget, type Kept } from './run-board-sound-budget'
import { run_board_sound_name } from './run-board-sound-name'

const NOW_MS = 1_000_000_000_000
const BYTES = 10

// A kept sound of `BYTES` last used `days` ago.
function kept(name: string, days: number): Kept {
	return { name, bytes: BYTES, used_ms: NOW_MS - days * run_board_sound_name.IN_USE_MS }
}

// Listed out of order, so the budget's own ordering decides.
const KEPT = [kept('five', 5), kept('recent', 0), kept('ten', 10), kept('three', 3)]

describe('run_board_sound_budget.over_budget', () => {
	it('picks the least recently used past the budget, oldest first in the count', () => {
		expect(run_board_sound_budget.over_budget(KEPT, NOW_MS, 2 * BYTES)).toStrictEqual([
			'five',
			'ten',
		])
	})

	it('never picks a sound used within the in-use window, even past the budget', () => {
		expect(run_board_sound_budget.over_budget(KEPT, NOW_MS, 0)).toStrictEqual([
			'three',
			'five',
			'ten',
		])
	})

	it('picks nothing while the total is within the budget', () => {
		expect(run_board_sound_budget.over_budget(KEPT, NOW_MS, KEPT.length * BYTES)).toStrictEqual([])
	})
})
