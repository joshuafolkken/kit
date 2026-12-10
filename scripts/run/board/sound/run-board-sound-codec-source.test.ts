import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_source, type Voice } from './run-board-sound-codec-source'

// A source model played back: a harmonic past half its voice's rate folds back under it, each partial
// of an imaged voice has its image above the half at the rule's level, a harmonic's levels are its
// ratio times the voice's envelope, and nothing is made at or above the board's half rate.

const { IMAGE_POWER, folded, image_gain, levels_of, partials_of, sound_of } =
	run_board_sound_codec_source
const DIAL_HZ = 1762
const DIAL_RATE = 22_050
const CALL_HZ = 1000
const CALL_RATE = 16_000
const TRILL_HZ = 3649
const END_MS = 100

function voice_of(more: Partial<Voice>): Voice {
	return {
		at: 0,
		pitch: [
			[0, CALL_HZ],
			[END_MS, CALL_HZ],
		],
		envelope: [
			[0, 1],
			[END_MS, 0],
		],
		harmonics: [{ multiple: 1, ratio: [[0, 1]] }],
		...more,
	}
}

describe('run_board_sound_codec_source.folded', () => {
	it('folds the dial’s harmonics 7-11 back under its 22 050 Hz rate', () => {
		const hz = [7, 8, 9, 10, 11].map((multiple) =>
			Math.round(folded(multiple, DIAL_RATE / DIAL_HZ) * DIAL_HZ),
		)

		expect(hz).toStrictEqual([9716, 7954, 6192, 4430, 2668])
	})

	it('keeps a harmonic under half the rate, and every harmonic of a voice with no rate', () => {
		expect(folded(3, DIAL_RATE / DIAL_HZ)).toBe(3)
		expect(folded(11)).toBe(11)
	})
})

describe('run_board_sound_codec_source.image_gain', () => {
	it('quiets an image the further under half the rate its partial lies', () => {
		const rate_ratio = CALL_RATE / CALL_HZ

		expect(image_gain(4, rate_ratio)).toBeCloseTo((4 / 12) ** IMAGE_POWER)
		expect(image_gain(1, rate_ratio)).toBeLessThan(image_gain(4, rate_ratio))
		expect(image_gain(rate_ratio / 2, rate_ratio)).toBe(1)
	})
})

describe('run_board_sound_codec_source.levels_of', () => {
	it('expands a ratio over the envelope at every knot of either, none past its end', () => {
		const envelope = [
			[0, 0],
			[END_MS, 1],
		] as const
		const ratio = [
			[0, 0.5],
			[50, 1],
			[150, 1],
		] as const

		expect(levels_of(envelope, ratio)).toStrictEqual([
			[0, 0],
			[50, 0.5],
			[END_MS, 1],
		])
		expect(levels_of(envelope, ratio, 2).map(([, level]) => level)).toStrictEqual([0, 1, 2])
	})
})

describe('run_board_sound_codec_source.partials_of', () => {
	it('adds each partial’s image above half the rate on an imaged voice alone', () => {
		const rate_ratio = CALL_RATE / CALL_HZ
		const imaged = partials_of(voice_of({ rate: CALL_RATE, imaged: true }))

		expect(imaged.map(({ ratio }) => ratio)).toStrictEqual([1, rate_ratio - 1])
		expect(imaged[1]?.levels[0]?.[1]).toBeCloseTo(image_gain(1, rate_ratio))
		expect(partials_of(voice_of({ rate: CALL_RATE }))).toHaveLength(1)
	})

	it('makes no partial at or above the board’s 24 kHz half rate', () => {
		const harmonics = [5, 7, 9].map((multiple) => ({ multiple, ratio: [[0, 1]] as const }))
		const pitch = [
			[0, TRILL_HZ],
			[END_MS, TRILL_HZ],
		] as const

		expect(partials_of(voice_of({ pitch, harmonics })).map(({ ratio }) => ratio)).toStrictEqual([5])
	})
})

describe('run_board_sound_codec_source.sound_of', () => {
	it('lays a layer a voice and one a noise at the peak given', () => {
		const noise = {
			spectrum: [[1000, 2000, 0]] as const,
			knots: [[0, 1]] as const,
			seed: 7,
			peak: 1,
		}
		const sound = sound_of({ voices: [voice_of({}), voice_of({ at: 10 })], noises: [noise] }, 0.2)

		expect([sound.peak, sound.layers.length]).toStrictEqual([0.2, 3])
	})
})
