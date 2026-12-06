import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_circuits } from './run-board-sound-flux-circuits'
import { run_board_sound_voice } from './run-board-sound-voice'

// The time circuits' ROW and PROGRESS sounds: the switch on and off, the diode beep at its own rhythm
// and the confirm set.

const {
	beep_starts,
	confirm_samples,
	confirm_set,
	diode_beep,
	diode_beeps,
	switch_off,
	switch_on,
} = run_board_sound_flux_circuits

describe('run_board_sound_flux_circuits', () => {
	it('beeps from the start at its own rhythm, each beat ending within the time', () => {
		const starts = beep_starts(3000)

		expect(starts[0]).toBe(0)
		expect(starts.every((at, index) => index === 0 || at > (starts[index - 1] ?? at))).toBe(true)
		expect(beep_starts(10)).toStrictEqual([0])
	})

	it('beeps under a row only once its switch-on has ended', () => {
		expect(diode_beeps(100).every((value) => value === 0)).toBe(true)
		expect(diode_beeps(4000).some((value) => value !== 0)).toBe(true)
	})

	it('gives each sound the peak it is given', () => {
		const sounds = [diode_beep(0.1), switch_on(0.1), switch_off(0.1), confirm_set(0.1)]

		expect(sounds.map((sound) => sound.peak)).toStrictEqual([0.1, 0.1, 0.1, 0.1])
		expect(run_board_sound_voice.sound_samples(diode_beep(0.1)).length).toBeGreaterThan(0)
	})

	it('sets the confirm set to its own peak', () => {
		const peak = Math.max(...Array.from(confirm_samples(), (value) => Math.abs(value)))

		expect(peak).toBeCloseTo(0.2)
	})
})
