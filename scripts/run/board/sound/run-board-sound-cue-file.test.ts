import { existsSync, readdirSync } from 'node:fs'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_cue_file } from './run-board-sound-cue-file'
import { run_board_sound_cues } from './run-board-sound-cues'
import { run_board_sound_wav } from './run-board-sound-wav'

// A cue's sound is made by a preparer alone: a board reads it from the store, and meets none there
// until a preparer made it.

const create_directory = temporary_directory()
const { CUES } = run_board_sound_cues
const PREFIX = 'run-board-sound-cue-file-'

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_cue_file.stored', () => {
	it('reads none the store lacks, and writes nothing', () => {
		const directory = create_directory(PREFIX)

		expect(run_board_sound_cue_file.stored('human', directory)).toBeUndefined()
		expect(readdirSync(directory)).toStrictEqual([])
	})

	it('reads the cue a preparer made, under the name it was made by', () => {
		const directory = create_directory(PREFIX)
		const made = run_board_sound_wav.cached_wav('human', CUES.human.notes, directory)
		const file = run_board_sound_cue_file.stored('human', directory)

		expect([file, existsSync(file ?? '')]).toStrictEqual([made, true])
	})
})

describe('run_board_sound_cue_file.made', () => {
	it('makes every cue, each by its own notes', () => {
		const cached = vi.spyOn(run_board_sound_wav, 'cached_wav').mockReturnValue(undefined)

		run_board_sound_cue_file.made()

		expect(cached.mock.calls).toStrictEqual(
			Object.entries(CUES).map(([name, { notes }]) => [name, notes]),
		)
	})
})
