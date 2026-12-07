import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_re_entry } from './run-board-sound-flux-re-entry'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// BTTF1's RE-ENTRY, the ENDING's sound: the crack, the dip, the sound's end, in that order.

const { CRACK_MS, DIP_MS, END_MS, re_entry } = run_board_sound_flux_re_entry
const MS_PER_SECOND = 1000

describe('run_board_sound_flux_re_entry', () => {
	it('stages the crack, the dip and the end in order', () => {
		expect(CRACK_MS).toBeLessThan(DIP_MS)
		expect(DIP_MS).toBeLessThan(END_MS)
	})

	it('sounds the whole re-entry at the peak it is given', () => {
		const sound = re_entry(0.17)
		const samples = run_board_sound_voice.sound_samples(sound)

		expect(sound.peak).toBe(0.17)
		expect((samples.length * MS_PER_SECOND) / run_board_sound_shape.SAMPLE_RATE).toBeGreaterThan(
			DIP_MS,
		)
	})
})
