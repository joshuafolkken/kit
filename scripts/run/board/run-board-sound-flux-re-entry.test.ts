import { describe, expect, it } from 'vitest'
import { run_board_sound_filter } from './run-board-sound-filter'
import { run_board_sound_flux_re_entry } from './run-board-sound-flux-re-entry'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// BTTF1's RE-ENTRY, the ENDING's sound: the crack, the dip, the sound's end, in that order.

const { CRACK_MS, DIP_MS, END_MS, RUMBLE_THUMPS_MS, re_entry } = run_board_sound_flux_re_entry
const MS_PER_SECOND = 1000
const HIGH_BAND = { low_hz: 8000, high_hz: 12_000 }
// The stretch read on each side of a thump's onset, and the rise in 8-12 kHz it may bring: under
// 2 dB, the noise's own swing between two such stretches.
const ONSET_MS = 15
const RISE_LIMIT = 1.25

function rms_of(samples: Samples, from_ms: number, to_ms: number): number {
	const part = samples.subarray(
		run_board_sound_voice.sample_at(from_ms),
		run_board_sound_voice.sample_at(to_ms),
	)

	return Math.sqrt(part.reduce((sum, value) => sum + value * value, 0) / part.length)
}

describe('run_board_sound_flux_re_entry', () => {
	it('stages the crack, the dip and the end in order', () => {
		expect(CRACK_MS).toBeLessThan(DIP_MS)
		expect(DIP_MS).toBeLessThan(END_MS)
	})

	it('brings no rise in 8-12 kHz with the rumble’s thumps, as the clip has none over 1 kHz', () => {
		const samples = run_board_sound_voice.sound_samples(re_entry(0.17))
		const high = run_board_sound_filter.banded(samples, HIGH_BAND)
		const rises = RUMBLE_THUMPS_MS.map(
			(at) => rms_of(high, at, at + ONSET_MS) / rms_of(high, at - ONSET_MS, at),
		)

		expect(Math.max(...rises)).toBeLessThan(RISE_LIMIT)
	})

	it('sounds the whole re-entry at the peak it is given', () => {
		const sound = re_entry(0.17)
		const samples = run_board_sound_voice.sound_samples(sound)

		expect(sound.peak).toBe(0.17)
		expect((samples.length * MS_PER_SECOND) / run_board_sound_shape.SAMPLE_RATE).toBeGreaterThan(
			DIP_MS,
		)
	})
})
