import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_k7u } from './run-board-sound-flux-k7u'
import { run_board_sound_flux_lines } from './run-board-sound-flux-lines'

// The k7u pass's moments, in the order the clip has them, which the NOTICE's picture is timed to.

const { BANG_MS, FLASH_MS, JUMP_MS, K7U_LAYERS, SECOND_FLASH_MS, ZAP_MS } = run_board_sound_flux_k7u

describe('run_board_sound_flux_k7u', () => {
	it('runs flash, second flash, zap, jump and its bangs in the clip’s order', () => {
		const moments = [FLASH_MS, SECOND_FLASH_MS, ZAP_MS, JUMP_MS, ...BANG_MS]

		expect(moments).toStrictEqual(moments.toSorted((first, second) => first - second))
		expect(BANG_MS).toHaveLength(3)
		expect(run_board_sound_flux_lines.TAIL_END_MS).toBeGreaterThan(BANG_MS.at(-1) ?? JUMP_MS)
	})

	it('layers the roar, the whine, the engine, the lines, the bangs and the tail', () => {
		expect(K7U_LAYERS.length).toBeGreaterThanOrEqual(10)
	})
})
