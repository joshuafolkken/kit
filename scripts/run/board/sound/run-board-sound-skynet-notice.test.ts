import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { describe, expect, it } from 'vitest'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'
import { run_board_sound_skynet_notice } from './run-board-sound-skynet-notice'
import { run_board_sound_voice } from './run-board-sound-voice'

// The skynet NOTICE's one-shots: the reboot's first burst as its call, T2's Galleria pulse train as
// its peak, the motel's cursor bursts and chosen response, and the MATCH as its close, at the motel's
// balance. Computed in memory; nothing is written or played.

const { BED_PEAK, CALL, CLOSE, PEAK, VISION_PEAK, blink_cues, cursor_cues } =
	run_board_sound_skynet_notice
const { FIRST_BURST, TYPED_END, reboot_burst } = run_board_sound_skynet_film
const { ms_of_sound, runs_of } = run_board_sound_skynet_fixture
const { TICK_MS, PEAK_TICKS, TRACE_EVERY } = run_board_theme_host_state
const BURST_PEAK = 0.08

function runs(sound: Parameters<typeof run_board_sound_voice.sound_samples>[0]): Array<number> {
	return runs_of(run_board_sound_voice.sound_samples(sound)).map(({ ms }) => Math.round(ms))
}

describe('run_board_sound_skynet_notice call and close', () => {
	it('calls with the reboot’s first burst, as the OPENING plays it', () => {
		const { sound_samples } = run_board_sound_voice

		expect(CALL.peak).toBe(0.16)
		expect(sound_samples(CALL)).toStrictEqual(sound_samples(reboot_burst(FIRST_BURST, 9020, 1)))
	})

	it('closes with the MATCH at the close’s level', () => {
		expect(CLOSE.layers).toBe(TYPED_END.layers)
		expect(CLOSE.peak).toBe(0.12)
	})
})

describe('run_board_sound_skynet_notice.PEAK', () => {
	it('plays all ten pulses, the tenth cut short, a short gap between each', () => {
		expect(runs(PEAK)).toStrictEqual([...Array.from({ length: 9 }, () => 124), 100])
	})

	it('spaces the pulses at the film’s period', () => {
		const starts = runs_of(run_board_sound_voice.sound_samples(PEAK)).map(({ at_ms }) => at_ms)

		expect(starts.map((at_ms) => Math.round(at_ms))).toStrictEqual(
			Array.from({ length: 10 }, (_, index) => index * 144),
		)
	})

	it('lays its second harmonic beside the ~2.1 kHz line', () => {
		expect(PEAK.layers).toHaveLength(2)
		expect(PEAK.peak).toBe(0.22)
	})
})

describe('run_board_sound_skynet_notice blinks', () => {
	it('sounds only the second and third blinks, the train covering the first', () => {
		const every = TRACE_EVERY * TICK_MS

		expect(blink_cues().map(({ at_ms }) => at_ms)).toStrictEqual([
			PEAK_TICKS * TICK_MS + every,
			PEAK_TICKS * TICK_MS + every + every,
		])
	})

	it('blinks with one pulse of the train, at the train’s level', () => {
		const [cue] = blink_cues()

		expect(runs(cue?.sound ?? PEAK)).toStrictEqual([124])
		expect(cue?.sound.peak).toBe(PEAK.peak)
	})
})

describe('run_board_sound_skynet_notice cursor', () => {
	it('bursts on each cursor move in the film’s order, then plays the chosen response', () => {
		const cues = cursor_cues()
		const bursts = cues.slice(0, -1)
		const film = [1168, 1152, 1138, 1143, 1160, 1175].map((hz) => ({ tone: { hz } }))
		const times = cues.map(({ at_ms }) => at_ms)

		expect(bursts.slice(0, 6).map(({ sound }) => sound.layers[0]?.[0])).toMatchObject(film)
		expect(bursts.every(({ sound }) => sound.peak === BURST_PEAK)).toBe(true)
		expect(times).toStrictEqual(times.toSorted((left, right) => left - right))
	})

	it('plays the chosen response as eleven ~1.16 kHz bursts, a cursor step after its last move', () => {
		const times = cursor_cues()
			.slice(-3)
			.map(({ at_ms }) => at_ms)
		const steps = times.slice(1).map((at_ms, index) => at_ms - (times[index] ?? 0))
		const sound = cursor_cues().at(-1)?.sound ?? PEAK

		expect(runs(sound)).toHaveLength(11)
		expect(steps[1]).toBe(steps[0])
		expect(ms_of_sound(sound)).toBe(955)
	})
})

describe('run_board_sound_skynet_notice balance', () => {
	it('sets the chosen bursts, the bed and the vision under the cursor’s bursts as the motel has them', () => {
		const chosen = cursor_cues().at(-1)?.sound.peak ?? 0

		expect(chosen / BURST_PEAK).toBeCloseTo(0.64, 12)
		expect(BED_PEAK / BURST_PEAK).toBeCloseTo(0.24, 12)
		expect(VISION_PEAK / BURST_PEAK).toBeCloseTo(0.068, 12)
	})

	it('keeps the cursor’s bursts under the call', () => {
		expect(BURST_PEAK).toBeLessThan(CALL.peak)
	})
})
