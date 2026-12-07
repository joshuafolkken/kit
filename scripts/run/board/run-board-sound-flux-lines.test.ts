import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_k7u } from './run-board-sound-flux-k7u'
import { run_board_sound_flux_lines } from './run-board-sound-flux-lines'
import { run_board_sound_voice } from './run-board-sound-voice'

// The pass's tail: two lines burning out after the jump, the NOTICE's last sound.

const { TAIL_END_MS, TAIL_HIGH, TAIL_LOW } = run_board_sound_flux_lines

describe('run_board_sound_flux_lines', () => {
	it('ends the pass after its last bang', () => {
		expect(TAIL_END_MS).toBeGreaterThan(run_board_sound_flux_k7u.BANG_MS.at(-1) ?? 0)
	})

	it('sounds both lines', () => {
		for (const line of [TAIL_HIGH, TAIL_LOW]) {
			const samples = run_board_sound_voice.sound_samples({ peak: 1, layers: [[line]] })

			expect(samples.some((value) => value !== 0)).toBe(true)
		}
	})
})
