import { run_board_theme_addon_api } from '#scripts/run/board/theme/addon/run-board-theme-addon-api'
import { describe, expect, it } from 'vitest'
import { run_board_theme_ghost_data } from './run-board-theme-ghost-data'
import { run_board_theme_ghost_ring } from './run-board-theme-ghost-ring'

// The ghost theme's ring of text: how much further it turns before any letter moves to another cell,
// against the ring's own placing of its letters (`run_board_theme_draw.ring_point`).

const { letter_count, turns_to_move } = run_board_theme_ghost_ring
const { ring_point } = run_board_theme_addon_api
const { RING } = run_board_theme_ghost_data
const CENTER = { x: 20, y: 6 }
const RADIUS = { x: 9, y: 4 }
const NUDGE = 1e-9
// Spins off every cell edge, so the cells just past each are the spin's own.
const SPINS = [0.013, 0.137, 0.311, 0.777]

// Every letter's cell at `spin`.
function cells_at(spin: number): string {
	const count = letter_count(RADIUS)

	return Array.from({ length: count }, (_, index) => {
		const { x, y } = ring_point(CENTER, RADIUS, spin + index / count)

		return `${String(x)},${String(y)}`
	}).join(' ')
}

describe('run_board_theme_ghost_ring.letter_count', () => {
	it('carries as many letters as the ring’s width at its density, one at least', () => {
		expect(letter_count(RADIUS)).toBe(Math.max(1, Math.round(RADIUS.x * RING.density)))
		expect(letter_count({ x: 0, y: 0 })).toBe(1)
	})
})

describe('run_board_theme_ghost_ring.turns_to_move', () => {
	it.each(SPINS)(
		'moves no letter before the turn it names, and one just past it from %d',
		(spin) => {
			const ahead = turns_to_move(CENTER, RADIUS, spin)

			expect(ahead).toBeGreaterThan(0)
			expect(ahead).toBeLessThanOrEqual(1 / letter_count(RADIUS))
			expect(cells_at(spin + ahead - NUDGE)).toBe(cells_at(spin + NUDGE))
			expect(cells_at(spin + ahead + NUDGE)).not.toBe(cells_at(spin + NUDGE))
		},
	)
})
