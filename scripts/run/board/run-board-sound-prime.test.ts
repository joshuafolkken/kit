import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_palettes_rk800 } from './run-board-sound-palettes-rk800'
import { run_board_sound_prime } from './run-board-sound-prime'
import { run_board_sound_voice } from './run-board-sound-voice'

// The sounds a ROW or a PROGRESS places whatever its length, kept in memory at a theme's first showing.

const { RK800 } = run_board_sound_palettes_rk800
const { length_free_sounds, prime } = run_board_sound_prime

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_prime.length_free_sounds', () => {
	it('takes the row’s start and end, its beats, the PROGRESS cues and its typed end', () => {
		const sounds = length_free_sounds(RK800)

		expect(sounds).toContain(RK800.row.start)
		expect(sounds).toContain(RK800.row.end)
		expect(sounds).toContain(RK800.progress_end)
	})

	it('reaches both of rk800’s analysis takes through its sample texts', () => {
		const texts = RK800.row.texts ?? []
		const with_clues = texts.map((text) => RK800.row.beats?.(40, text).length ?? 0)

		expect(Math.max(...with_clues)).toBeGreaterThan(Math.min(...with_clues))
	})
})

describe('run_board_sound_prime.prime', () => {
	it('keeps each length-free sound in memory', () => {
		const kept = vi.spyOn(run_board_sound_voice, 'kept')

		prime(RK800)

		expect(kept.mock.calls.map(([sound]) => sound)).toStrictEqual(length_free_sounds(RK800))
	})
})
