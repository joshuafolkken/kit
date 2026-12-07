import { describe, expect, it } from 'vitest'
import { run_board_sound_skynet_ending } from './run-board-sound-skynet-ending'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'
import { run_board_sound_voice } from './run-board-sound-voice'

// The skynet ENDING's traced sounds: the Λ chirp as the picture squeezes to a line, and the click,
// swirl and three sweeps of T2's final shutdown. Computed in memory; nothing is written or played.

const { LAMBDA, SHUTDOWN } = run_board_sound_skynet_ending
const { crossings, loudest_between, ms_of_sound } = run_board_sound_skynet_fixture

describe('run_board_sound_skynet_ending.LAMBDA', () => {
	it('lasts its pitch track, its high noise under it', () => {
		expect(ms_of_sound(LAMBDA)).toBe(440)
		expect(LAMBDA.layers).toHaveLength(2)
		expect(LAMBDA.peak).toBe(0.035)
	})

	it('rises to its top and falls: faster near its top than at its start', () => {
		const samples = run_board_sound_voice.sound_samples({
			...LAMBDA,
			layers: [LAMBDA.layers[0] ?? []],
		})

		expect(crossings(samples, 150, 200)).toBeGreaterThan(crossings(samples, 0, 50))
		expect(crossings(samples, 315, 365)).toBeLessThan(crossings(samples, 150, 200))
	})
})

describe('run_board_sound_skynet_ending.SHUTDOWN', () => {
	it('lasts to the second sweep’s end, five layers together', () => {
		expect(ms_of_sound(SHUTDOWN)).toBe(1700)
		expect(SHUTDOWN.layers).toHaveLength(5)
		expect(SHUTDOWN.peak).toBe(0.1)
	})

	it('glides its fundamental down from ~2.45 kHz to ~0.79 kHz, steep first and slowing', () => {
		const glide = run_board_sound_voice.sound_samples({
			peak: 1,
			layers: [SHUTDOWN.layers[0] ?? []],
		})
		const early = crossings(glide, 155, 255) / 0.2
		const late = crossings(glide, 1135, 1235) / 0.2

		expect(early).toBeGreaterThan(1900)
		expect(late).toBeLessThan(900)
	})

	it('swells to the dot’s end and fades past it', () => {
		const samples = run_board_sound_voice.sound_samples(SHUTDOWN)

		expect(loudest_between(samples, 800, 950)).toBeGreaterThan(loudest_between(samples, 1400, 1700))
	})
})
