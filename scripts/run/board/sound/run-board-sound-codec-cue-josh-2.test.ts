import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_josh } from './run-board-sound-codec-cue-josh'
import { run_board_sound_codec_cue_josh_2 } from './run-board-sound-codec-cue-josh-2'
import { run_board_sound_formant } from './run-board-sound-formant'

// JOSH_2, the long second cry: SOUND 1's "Josh!" with its vowel's body held longer. The
// rendered sound is pinned by `run-board-sound-codec-instruments.golden.test.ts`.

const { JOSH } = run_board_sound_codec_cue_josh
const { JOSH_2, JOSH_2_CHIP } = run_board_sound_codec_cue_josh_2
const { length_ms } = run_board_sound_formant
const ADDED_MS = 340
const VOWEL_FROM_MS = 85

describe('run_board_sound_codec_cue_josh_2', () => {
	it('lasts SOUND 1’s word and the held vowel’s added time', () => {
		expect(length_ms(JOSH_2)).toBe(length_ms(JOSH) + ADDED_MS)
		expect(JOSH_2_CHIP[0]?.note.length).toBe(length_ms(JOSH_2))
	})

	it('keeps the onset’s knots as SOUND 1 has them, the knots after the body moved on', () => {
		const onset = JOSH.voicing.filter(([at]) => at <= VOWEL_FROM_MS)

		expect(JOSH_2.voicing.slice(0, onset.length)).toStrictEqual(onset)
		expect(JOSH_2.voicing.at(-1)).toStrictEqual([
			(JOSH.voicing.at(-1)?.[0] ?? 0) + ADDED_MS,
			JOSH.voicing.at(-1)?.[1],
		])
	})

	it('stretches every formant and noise band alike, their levels and widths kept', () => {
		const bands = [...JOSH_2.formants, ...JOSH_2.frication]
		const sources = [...JOSH.formants, ...JOSH.frication]

		expect(bands.map(({ width }) => width)).toStrictEqual(sources.map(({ width }) => width))
		expect(bands.map(({ level }) => level.map(([, value]) => value))).toStrictEqual(
			sources.map(({ level }) => level.map(([, value]) => value)),
		)
	})

	it('rises quickly to its peak and never ends higher than it starts', () => {
		const hz = JOSH_2.pitch.map(([, value]) => value)

		expect(Math.max(...hz)).toBeGreaterThan(hz[0] ?? 0)
		expect(hz.at(-1)).toBeLessThan(hz[0] ?? 0)
	})
})
