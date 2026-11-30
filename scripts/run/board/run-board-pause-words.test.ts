import { describe, expect, it } from 'vitest'
import { run_board_pause } from './run-board-pause'
import { run_board_pause_words } from './run-board-pause-words'

// The words a paused row says where no stop was recorded: one wording, the pause reader's own.

describe('run_board_pause_words.FALLBACK', () => {
	it('asks a person to read the issue and says no stop was recorded', () => {
		expect(run_board_pause_words.FALLBACK).toBe(
			'person: read the issue and decide (no stop recorded)',
		)
	})

	it('is the wording the pause reader falls back on', () => {
		expect(run_board_pause.FALLBACK).toBe(run_board_pause_words.FALLBACK)
	})
})
