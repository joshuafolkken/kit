import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_josh } from './run-board-sound-codec-cue-josh'
import { run_board_sound_codec_cue_josh_1 } from './run-board-sound-codec-cue-josh-1'
import { run_board_sound_formant } from './run-board-sound-formant'

// JOSH_1, the urgent first cry: SOUND 1's "Josh!" as it is, sung higher and falling away. The
// rendered sound is pinned by `run-board-sound-codec-instruments.golden.test.ts`.

const { JOSH } = run_board_sound_codec_cue_josh
const { JOSH_1, JOSH_1_CHIP } = run_board_sound_codec_cue_josh_1
const { length_ms } = run_board_sound_formant

describe('run_board_sound_codec_cue_josh_1', () => {
	it('keeps SOUND 1’s voice, formants and timing, its own pitch and seed', () => {
		expect(JOSH_1).toMatchObject({
			voicing: JOSH.voicing,
			formants: JOSH.formants,
			frication: JOSH.frication,
		})
		expect(JOSH_1.pitch).not.toStrictEqual(JOSH.pitch)
		expect(JOSH_1.seed).not.toBe(JOSH.seed)
	})

	it('starts higher than SOUND 1 and falls away to its end', () => {
		const hz = JOSH_1.pitch.map(([, value]) => value)

		expect(hz[0]).toBeGreaterThan(JOSH.pitch[0]?.[1] ?? 0)
		expect(hz.every((value, index) => index === 0 || value <= (hz[index - 1] ?? 0))).toBe(true)
	})

	it('plays one note as long as SOUND 1’s word', () => {
		expect(JOSH_1_CHIP).toHaveLength(1)
		expect(JOSH_1_CHIP[0]?.note.length).toBe(length_ms(JOSH))
	})
})
