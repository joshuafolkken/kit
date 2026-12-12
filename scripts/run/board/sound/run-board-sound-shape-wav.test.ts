import { existsSync } from 'node:fs'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_shape_wav } from './run-board-sound-shape-wav'
import { run_board_sound_typing } from './run-board-sound-typing'

// joshuafolkken/kit#8917: a theme voice's WAVs — a voice scaled to its peak and written once, and a
// typing loop of one part a letter.

const { SAMPLE_RATE } = run_board_sound_shape
const { looped, typing_wav, voice_wav } = run_board_sound_shape_wav
const MS_PER_SECOND = 1000
const PEAK = 0.5
const LETTER_MS = 50
const PART_MS = 20
const DIRECTORY_PREFIX = 'run-board-sound-shape-'
const create_directory = temporary_directory()

function count_of(ms: number): number {
	return Math.round((ms * SAMPLE_RATE) / MS_PER_SECOND)
}

describe('run_board_sound_shape_wav.looped', () => {
	it('loops one part a letter, as many letters as the teletype trill', () => {
		const loop = looped(Float64Array.of(1), LETTER_MS)

		expect(loop).toHaveLength(count_of(LETTER_MS) * run_board_sound_typing.TRILL_PAIRS)
		expect(loop[count_of(LETTER_MS)]).toBe(1)
	})

	it('presses once every `every` letters, the loop as long as one a letter', () => {
		const every = 2
		const loop = looped(Float64Array.of(1), LETTER_MS, every)

		expect(loop).toHaveLength(count_of(LETTER_MS) * run_board_sound_typing.TRILL_PAIRS)
		expect([loop[0], loop[count_of(LETTER_MS)], loop[count_of(LETTER_MS * every)]]).toStrictEqual([
			1, 0, 1,
		])
	})

	it('lets a press cut short die away to its end rather than stop mid-wave', () => {
		const press = new Float64Array(count_of(LETTER_MS) * 2).fill(1)
		const unit = count_of(LETTER_MS)
		const loop = looped(press, LETTER_MS)

		expect([loop[0], loop[unit - 1]]).toStrictEqual([1, 0])
		expect(loop[unit - 2]).toBeGreaterThan(0)
	})
})

describe('run_board_sound_shape_wav WAVs', () => {
	it('writes a voice once under the directory, the same path asked again', () => {
		const directory = create_directory(DIRECTORY_PREFIX)
		const voice = {
			name: 'shape-test',
			key: '',
			peak: PEAK,
			render: () => Float64Array.of(0.5, -0.5),
		}
		const file = voice_wav(voice, directory)

		expect(file).toBeDefined()
		expect(existsSync(file ?? '')).toBe(true)
		expect(voice_wav(voice, directory)).toBe(file)
	})

	it('writes a typing loop keyed by its letter pace', () => {
		const directory = create_directory(DIRECTORY_PREFIX)
		const voice = { name: 'shape-typing', peak: PEAK, part: () => Float64Array.of(1) }
		const slow = typing_wav(voice, LETTER_MS, directory)

		expect(slow).toBeDefined()
		expect(typing_wav(voice, PART_MS, directory)).not.toBe(slow)
	})

	it('writes a loop pressed every second letter apart from one pressed each letter', () => {
		const directory = create_directory(DIRECTORY_PREFIX)
		const voice = { name: 'shape-every', peak: PEAK, part: () => Float64Array.of(1) }
		const each = typing_wav(voice, LETTER_MS, directory)

		expect(typing_wav({ ...voice, every: 2 }, LETTER_MS, directory)).not.toBe(each)
	})
})
