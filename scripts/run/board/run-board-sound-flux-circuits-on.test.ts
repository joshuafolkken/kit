import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_circuits_on } from './run-board-sound-flux-circuits-on'
import { run_board_sound_flux_switch_on } from './run-board-sound-flux-switch-on'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The OPENING's sounds: the switch-on with its two kyu units after it, and the gauges' buun.

const { BUUN_MS, SWITCHED_ON_MS, buun, switched_on } = run_board_sound_flux_circuits_on
const { SAMPLE_RATE } = run_board_sound_shape
const MS_PER_SECOND = 1000

function ms_of(samples: Float64Array): number {
	return (samples.length * MS_PER_SECOND) / SAMPLE_RATE
}

describe('run_board_sound_flux_circuits_on', () => {
	it('lasts at least the switch-on, its kyu units inside it', () => {
		expect(SWITCHED_ON_MS).toBeGreaterThanOrEqual(run_board_sound_flux_switch_on.SWITCH_ON_MS)
	})

	it('sounds the switch-on through its kyu units, at the peak it is given', () => {
		const sound = switched_on(0.2)
		const samples = run_board_sound_voice.sound_samples(sound)

		expect(sound.peak).toBe(0.2)
		expect(ms_of(samples)).toBeGreaterThanOrEqual(SWITCHED_ON_MS - 1)
	})

	it('sounds the buun about as long as measured', () => {
		const samples = run_board_sound_voice.sound_samples(buun(0.1))

		expect(ms_of(samples)).toBeGreaterThan(BUUN_MS / 2)
		expect(samples.some((value) => value !== 0)).toBe(true)
	})
})
