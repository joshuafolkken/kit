import { readdirSync } from 'node:fs'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_wav, type SampledSound } from './run-board-sound-wav'

// A resolve with every render held back (`held`): what the store holds is read, a sound it lacks is
// noted missing and neither rendered nor written, and the hold ends with the call, a throwing one too.

const { held, render_count, resolved_samples } = run_board_sound_wav
const create_directory = temporary_directory()
const PREFIX = 'run-board-sound-wav-held-'
const SAMPLES: Int16Array = Int16Array.from([0, 1000, -1000])
const RATE = 8000

function tone(key: string): SampledSound {
	return { name: 'tone', key, sample_rate: RATE, render: () => SAMPLES }
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_wav.held', () => {
	it('notes a missing sound and renders and writes nothing', () => {
		const directory = create_directory(PREFIX)
		const sound = tone('a')
		const render = vi.spyOn(sound, 'render')
		const renders = render_count()

		expect(held(() => resolved_samples(sound, directory))).toStrictEqual({
			value: undefined,
			is_missing: true,
		})
		expect(render).not.toHaveBeenCalled()
		expect(render_count()).toBe(renders)
		expect(readdirSync(directory)).toHaveLength(0)
		expect(run_board_sound_wav.is_holding()).toBe(false)
	})

	it('reads a stored sound, noting nothing missing', () => {
		const directory = create_directory(PREFIX)
		const file = resolved_samples(tone('b'), directory)

		expect(held(() => resolved_samples(tone('b'), directory))).toStrictEqual({
			value: file,
			is_missing: false,
		})
	})

	it('lets go of the hold where the resolve throws', () => {
		const failure = 'resolve failed'

		expect(() =>
			held(() => {
				throw new Error(failure)
			}),
		).toThrow(failure)
		expect(run_board_sound_wav.is_holding()).toBe(false)
	})
})
