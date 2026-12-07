import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_k7u_roar } from './run-board-sound-flux-k7u-roar'

// The k7u pass's noise as measured: six bands, low to high, each a level a step for the whole pass.

const { ROAR_BANDS } = run_board_sound_flux_k7u_roar

describe('run_board_sound_flux_k7u_roar', () => {
	it('measures six bands, low to high, each as long as the others, never above full scale', () => {
		const steps = ROAR_BANDS[0]?.[2].length ?? 0

		expect(ROAR_BANDS.map(([low]) => low)).toStrictEqual([20, 150, 500, 1500, 4000, 10_000])
		expect(ROAR_BANDS.every((band) => band[2].length === steps)).toBe(true)
		expect(ROAR_BANDS.flatMap((band) => band[2]).every((level) => level <= 0)).toBe(true)
	})
})
