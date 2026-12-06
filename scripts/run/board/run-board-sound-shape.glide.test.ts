import { describe, expect, it } from 'vitest'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'

// A tone's glide by its curve: even steps of hertz when left out, as every theme before the skynet
// sounds had it, or even ratios — an exponential sweep. Computed in memory.

const { tone } = run_board_sound_shape
const { crossings } = run_board_sound_skynet_fixture
const SWEEP = { hz: 1000, to_hz: 4000, ms: 100, wave: 'sine' as const }

describe('run_board_sound_shape.tone glide curve', () => {
	it('glides by even steps of hertz with no curve given: 2.5 kHz half way', () => {
		// Cycles in the first half: (1 + 2.5) / 2 kHz × 0.05 s, twice each.
		const counted = crossings(tone(SWEEP), 0, 50)

		expect(Math.abs(counted - 175)).toBeLessThan(4)
	})

	it('glides by even ratios with an exponential curve: 2 kHz half way', () => {
		const sweep = tone({ ...SWEEP, curve: 'exponential' })
		// Cycles in the first half: 1 kHz × 0.1 s × (2 − 1) / ln 4, twice each.
		const expected = (2 * 100 * (2 - 1)) / Math.log(4)

		expect(Math.abs(crossings(sweep, 0, 50) - expected)).toBeLessThan(4)
	})

	it('glides a tone with no curve otherwise than an exponential one', () => {
		expect(tone({ ...SWEEP, curve: 'exponential' })).not.toStrictEqual(tone(SWEEP))
	})

	it('holds a steady tone alike on either curve', () => {
		const steady = { hz: 1000, ms: 50, wave: 'sine' as const }

		expect(tone({ ...steady, curve: 'exponential' })).toStrictEqual(tone(steady))
	})
})
