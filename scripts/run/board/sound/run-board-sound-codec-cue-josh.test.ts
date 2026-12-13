import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_josh } from './run-board-sound-codec-cue-josh'
import { run_board_sound_formant } from './run-board-sound-formant'

// The JOSH cry as a chip note: the formant voice rendered as one one-shot wave, played whole. The
// rendered sound is pinned by `run-board-sound-codec-instruments.golden.test.ts`.

const { JOSH, JOSH_CHIP, JOSH_RATE, NOISE, SH_LEVEL, voice_chip } = run_board_sound_codec_cue_josh
const { length_ms } = run_board_sound_formant
const HELD_HZ = 330

describe('run_board_sound_codec_cue_josh', () => {
	it('voices the word at a PS1 sample rate, the /ʃ/ under the noise level', () => {
		expect(JOSH.rate).toBe(JOSH_RATE)
		expect(SH_LEVEL).toBeLessThan(NOISE)
	})

	it('plays the word as one one-shot note as long as the word, at full level', () => {
		const [chip] = JOSH_CHIP

		expect(JOSH_CHIP).toHaveLength(1)
		expect(chip?.blocks).toBe(0)
		expect(chip?.note).toMatchObject({ length: length_ms(JOSH), gain: 1 })
		expect(chip?.note.instrument).toMatchObject({ rate: JOSH_RATE, pitch: HELD_HZ })
	})

	it('renders the word itself as the note’s wave', () => {
		const wave = voice_chip(JOSH, HELD_HZ)[0]?.note.instrument.wave?.() ?? []

		expect(wave).toHaveLength(Math.round((length_ms(JOSH) * JOSH_RATE) / 1000))
	})
})
