import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { describe, expect, it } from 'vitest'
import type { Cue } from './run-board-sound-score'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'
import { run_board_sound_skynet_opening } from './run-board-sound-skynet-opening'

// The skynet OPENING: T2's reboot on the film's own times from the cut — six bursts, the vision's
// tone, REROUTE's chirps, the ~718 Hz tone and the nine beeps. Computed in memory.

const { OPENING_CUES } = run_board_sound_skynet_opening
const { ms_of_sound } = run_board_sound_skynet_fixture
const { TICK_MS } = run_board_theme_host_state
const CUT_MS = 110 * TICK_MS
const BURST_PEAK = 0.07

function at_peak(peak: number): Array<Cue> {
	return OPENING_CUES.filter(({ sound }) => sound.peak === peak)
}

function beeps(): Array<Cue> {
	return OPENING_CUES.filter(({ sound }) => sound.layers.length === 3)
}

describe('run_board_sound_skynet_opening bursts', () => {
	it('lays six bursts at the film’s onsets', () => {
		expect(OPENING_CUES.slice(0, 6).map(({ at_ms }) => at_ms)).toStrictEqual([
			0, 535, 1265, 1635, 2655, 3160,
		])
	})

	it('sets each burst at its read level beside the loudest, the fifth', () => {
		const levels = OPENING_CUES.slice(0, 6).map(({ sound }) => sound.peak / BURST_PEAK)

		expect(levels.map((level) => Math.round(level * 100) / 100)).toStrictEqual([
			0.84, 0.75, 0.5, 0.95, 1, 0.5,
		])
	})
})

describe('run_board_sound_skynet_opening beeps', () => {
	it('beeps nine times after ALTERNATE POWER is whole, at the film’s period', () => {
		expect(beeps().map(({ at_ms }) => at_ms)).toStrictEqual(
			Array.from({ length: 9 }, (_, index) => 3400 + 51 + 227.5 * index),
		)
	})

	it('beeps a 1878 Hz tone for its measured length, its 2nd and 3rd partials beside it', () => {
		const [beep] = beeps()

		expect(beep?.sound.layers[0]).toStrictEqual([{ tone: { hz: 1878, ms: 113, wave: 'sine' } }])
		expect(ms_of_sound(beep?.sound ?? { peak: 0, layers: [] })).toBe(113)
	})
})

describe('run_board_sound_skynet_opening tones', () => {
	it('chirps as REROUTE types, the chirps’ lines to their end', () => {
		const [chirps] = at_peak(0.0062)

		expect(chirps?.at_ms).toBe(1980)
		expect(ms_of_sound(chirps?.sound ?? { peak: 0, layers: [] })).toBe(490)
	})

	it('holds the ~718 Hz tone, a gap, then on to the cut', () => {
		const tones = at_peak(0.0047)

		expect(tones.map(({ at_ms }) => at_ms)).toStrictEqual([2250, 2750])
		expect(tones.map(({ sound }) => sound.layers[0])).toStrictEqual([
			[{ tone: { hz: 718, ms: 200, wave: 'sine' } }],
			[{ tone: { hz: 718, ms: CUT_MS - 2750, wave: 'sine' } }],
		])
	})

	it('plays the vision’s tone from the red vision to the cut at the scene’s faint level', () => {
		const [vision] = at_peak(0.0005)

		expect(vision?.at_ms).toBe(300)
		expect(ms_of_sound(vision?.sound ?? { peak: 0, layers: [] })).toBe(CUT_MS - 300)
	})

	it('keeps the beeps’ peaks under the first burst’s and the vision the faintest of all', () => {
		const peaks = OPENING_CUES.map(({ sound }) => sound.peak)

		expect(beeps()[0]?.sound.peak).toBe(0.0355)
		expect(0.0355).toBeLessThan(OPENING_CUES[0]?.sound.peak ?? 0)
		expect(Math.min(...peaks)).toBe(0.0005)
		expect(OPENING_CUES).toHaveLength(6 + 1 + 1 + 2 + 9)
	})
})
