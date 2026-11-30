import { describe, expect, it, vi } from 'vitest'
import { run_board_sound_synth, type Note } from './run-board-sound-synth'
import { run_board_sound_wav } from './run-board-web-sound-wav'

// joshuafolkken/kit#9182: a browser's sound is a key its player asks back for the samples, synthesized
// by the terminal's own synth on the first ask and kept.

const { SAMPLE_RATE, cached_samples, cached_wav, rate_of, resolved_samples, sound_of } =
	run_board_sound_wav
const NOTES: ReadonlyArray<Note> = [{ pitch: 'C5', ms: 20, wave: 'square' }]
const OTHER_NOTES: ReadonlyArray<Note> = [{ pitch: 'E5', ms: 20, wave: 'square' }]
const LOW_RATE = 8000

describe('run_board_web_sound_wav.cached_wav', () => {
	it('names one sound by one key, a different score by another', () => {
		const key = cached_wav('ding', NOTES)

		expect(cached_wav('ding', NOTES)).toBe(key)
		expect(cached_wav('ding', OTHER_NOTES)).not.toBe(key)
		expect(key?.startsWith('web-sound:ding:')).toBe(true)
	})

	it('synthesizes the samples the terminal’s synth makes, once, on the first ask', () => {
		const key = cached_wav('once', NOTES) ?? ''
		const sound = sound_of(key)
		const first = sound?.samples()

		expect(first).toStrictEqual(run_board_sound_synth.samples_of(NOTES, SAMPLE_RATE))
		expect(sound?.samples()).toBe(first)
		expect(rate_of(key)).toBe(SAMPLE_RATE)
	})
})

describe('run_board_web_sound_wav.resolved_samples', () => {
	it('renders nothing until asked, then once, at the sound’s own rate', () => {
		const render = vi.fn(() => new Int16Array([1, -1]))
		const key = resolved_samples({ name: 'trill', key: 'k', sample_rate: LOW_RATE, render }) ?? ''

		expect(render).not.toHaveBeenCalled()
		sound_of(key)?.samples()
		sound_of(key)?.samples()

		expect(render).toHaveBeenCalledOnce()
		expect(rate_of(key)).toBe(LOW_RATE)
	})
})

describe('run_board_web_sound_wav.cached_samples', () => {
	it('keeps samples already made under a key of their own', () => {
		const samples = new Int16Array([0, 1])
		const key = cached_samples('typed', samples, LOW_RATE) ?? ''

		expect(sound_of(key)?.samples()).toBe(samples)
		expect(rate_of(key)).toBe(LOW_RATE)
	})
})

describe('run_board_web_sound_wav.sound_of', () => {
	it('names no sound for a key it did not hand out', () => {
		const path = 'sounds/ding.wav'

		expect(sound_of(path)).toBeUndefined()
		expect(rate_of(path)).toBe(SAMPLE_RATE)
	})
})
