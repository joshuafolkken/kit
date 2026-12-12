import { describe, expect, it } from 'vitest'
import {
	run_board_sound_codec_console,
	type Instrument,
	type Note,
} from './run-board-sound-codec-console'

// The console engine: an ADSR as knots, a note as a voice at its speed and rate, its grain riding the
// note's speed and envelope, and a grain-only instrument as the noise channel.

const { adsr_knots, source_of, sound_of } = run_board_sound_codec_console
const ADSR = { attack: 10, decay: 40, sustain: 0.5, release: 80 }
const LENGTH = 100
const RATE = 22_050
const PITCH = 1000
const GRAIN = { spectrum: [[1000, 2000, 0]] as const, level: 0.1, seed: 3 }
const SAMPLE: Instrument = { rate: RATE, pitch: PITCH, harmonics: [[1, 1]], imaged: true }
const GLIDE = [
	[0, 1],
	[50, 2],
] as const

function note_of(instrument: Instrument, extra: Partial<Note> = {}): Note {
	return { instrument, length: LENGTH, gain: 0.5, envelope: ADSR, ...extra }
}

describe('run_board_sound_codec_console adsr_knots', () => {
	it('rises to full, decays to the sustain, holds to key-off and releases to silence', () => {
		const knots = adsr_knots(ADSR, LENGTH)

		expect(knots[0]).toEqual([0, 0])
		expect(knots[1]).toEqual([ADSR.attack, 1])
		expect(knots).toContainEqual([ADSR.attack + ADSR.decay, ADSR.sustain])
		expect(knots).toContainEqual([LENGTH, ADSR.sustain])
		expect(knots.at(-1)).toEqual([LENGTH + ADSR.release, 0])
	})

	it('falls steeply first, as an exponential decay does: half the fall in its first eighth', () => {
		const knots = adsr_knots(ADSR, LENGTH)
		const first_decay = knots.find(([ms]) => ms > ADSR.attack)

		expect(first_decay).toStrictEqual([ADSR.attack + ADSR.decay / 8, 1 - (1 - ADSR.sustain) / 2])
	})
})

describe('run_board_sound_codec_console source_of', () => {
	it('plays a note at its speed, its rate moving with it', () => {
		const { voices } = source_of([note_of(SAMPLE, { speed: GLIDE, at: 5 })])
		const [voice] = voices

		expect(voice?.pitch).toEqual([
			[0, PITCH],
			[50, PITCH * 2],
		])
		expect([voice?.rate, voice?.imaged, voice?.at]).toEqual([RATE, true, 5])
	})

	it('folds nothing on an oscillator with no rate', () => {
		const [voice] = source_of([note_of({ pitch: PITCH, harmonics: [[1, 1]] })]).voices

		expect(voice?.rate).toBeUndefined()
	})

	it('plays a grain-only instrument as noise alone, on its speed', () => {
		const noise: Instrument = { pitch: 0, harmonics: [], grain: GRAIN }
		const { voices, noises } = source_of([note_of(noise, { speed: GLIDE })])

		expect(voices).toEqual([])
		expect(noises[0]?.glide).toEqual(GLIDE)
		expect(noises[0]?.peak).toBeCloseTo(GRAIN.level * 0.5)
	})

	it('scales the loudest sample to the peak', () => {
		const sound = sound_of([note_of(SAMPLE)], 0.2)

		expect(sound.peak).toBe(0.2)
	})
})
