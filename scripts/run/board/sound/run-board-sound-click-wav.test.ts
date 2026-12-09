import { readFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_sound_click } from './run-board-sound-click'
import { run_board_sound_click_wav } from './run-board-sound-click-wav'
import { run_board_sound_wav } from './run-board-sound-wav'

// joshuafolkken/kit#8365: the matrix key click's typing WAV — written from the fixed-seed click, so the
// same pace reuses its file.

const { SAMPLE_RATE, typing_samples } = run_board_sound_click
const { typing_wav } = run_board_sound_click_wav
const LETTER_MS = 50
const RATE_OFFSET = 24
const DIRECTORY_PREFIX = 'run-board-sound-click-'
const create_directory = temporary_directory()

describe('run_board_sound_click_wav.typing_wav', () => {
	it('writes the clicks as a 48 kHz WAV', () => {
		const file = typing_wav(LETTER_MS, create_directory(DIRECTORY_PREFIX)) ?? ''
		const bytes = readFileSync(file)

		expect(path.basename(file)).toMatch(/^click-[\da-f]+\.wav$/u)
		expect(bytes.readUInt32LE(RATE_OFFSET)).toBe(SAMPLE_RATE)
		const expected = run_board_sound_wav.wav_of(typing_samples(LETTER_MS), SAMPLE_RATE)

		expect(bytes).toStrictEqual(Buffer.from(expected))
	})

	it('names the same WAV file on every call (ac-089f34f5)', () => {
		const directory = create_directory(DIRECTORY_PREFIX)

		expect(typing_wav(LETTER_MS, directory)).toBe(typing_wav(LETTER_MS, directory))
	})
})
