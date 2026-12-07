import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import { run_board_sound_flux_circuits } from './run-board-sound-flux-circuits'
import { run_board_sound_flux_kyu } from './run-board-sound-flux-kyu'
import type { Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The time circuits' ROW and PROGRESS sounds: the switch on and off, the diode beep at its own rhythm
// and the confirm set.

const {
	BEEP_RAMP_MS,
	CONFIRM_CLICK,
	CONFIRM_KYU,
	OFF_CLICK,
	OFF_HISS,
	OFF_KYU,
	OFF_WHINE,
	beep_starts,
	confirm_samples,
	confirm_set,
	diode_beep,
	diode_beeps,
	switch_off,
	switch_on,
} = run_board_sound_flux_circuits
const { sample_at } = run_board_sound_voice
const { body_of } = run_board_sound_flux_body

function loudest(samples: Samples): number {
	return Math.max(...Array.from(samples, (value) => Math.abs(value)))
}

// A body part's samples as rendered, at its own level.
function part_samples(part: BodyPart): Samples {
	return run_board_sound_voice.sound_samples({ peak: 0, layers: [[body_of(part)]] })
}

function window_of(samples: Samples, from_ms: number, to_ms: number): Samples {
	return samples.subarray(sample_at(from_ms), sample_at(to_ms))
}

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

	it('ramps the diode beep’s edges over `BEEP_RAMP_MS`, as slowly as the clip’s', () => {
		const samples = run_board_sound_voice.sound_samples(diode_beep(0.1))
		const top = loudest(samples)

		expect(loudest(window_of(samples, 0, BEEP_RAMP_MS / 3))).toBeLessThan(top / 2)
		expect(loudest(window_of(samples, BEEP_RAMP_MS, BEEP_RAMP_MS + 2))).toBeGreaterThan(top * 0.9)
	})

	it('sets the switch-off’s hiss on the whine’s own envelope, its loudest where the whine’s is', () => {
		const times = OFF_WHINE.map(([at]) => at)
		const ratios = OFF_HISS.knots.map(([, level], index) => level / (OFF_WHINE[index]?.[1] ?? 0))
		const sounding = ratios.filter((ratio) => Number.isFinite(ratio))

		expect(OFF_HISS.knots.map(([at]) => at)).toStrictEqual(times)
		expect(Math.max(...OFF_HISS.knots.map(([, level]) => level))).toBe(1)
		expect(Math.max(...sounding) - Math.min(...sounding)).toBeLessThan(1e-9)
	})
})

describe('run_board_sound_flux_circuits — each set’s balance', () => {
	it.each([
		['confirm', CONFIRM_KYU.scale, CONFIRM_CLICK],
		['switch-off', OFF_KYU.scale, OFF_CLICK],
	] as const)('keeps the %s set’s kyu burst under its click', (_name, scale, click) => {
		const burst = part_samples(run_board_sound_flux_kyu.unit_burst(scale))

		expect(loudest(burst)).toBeLessThan(loudest(part_samples(click)))
	})

	it('sets the confirm set to its own peak', () => {
		const peak = Math.max(...Array.from(confirm_samples(), (value) => Math.abs(value)))

		expect(peak).toBeCloseTo(0.2)
	})
})
