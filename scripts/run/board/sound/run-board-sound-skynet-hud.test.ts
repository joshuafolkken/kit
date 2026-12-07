import { describe, expect, it } from 'vitest'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'
import { run_board_sound_skynet_hud } from './run-board-sound-skynet-hud'
import { run_board_sound_voice } from './run-board-sound-voice'

// The skynet NOTICE's bed — the motel's HUD tones played round, fluttering — and the vision's own
// steady tone as a cue. Computed in memory; nothing is written or played.

const { bed, vision_cues } = run_board_sound_skynet_hud
const { loudest_between, ms_in } = run_board_sound_skynet_fixture
const { sample_at } = run_board_sound_voice
// Both layers' steps add to one cycle of this length, as read off the clip.
const CYCLE_MS = 3950

describe('run_board_sound_skynet_hud.bed', () => {
	it('lasts the length asked, a fresh array each call', () => {
		const first = bed(5000)
		const second = bed(5000)

		expect(ms_in(first.length)).toBe(5000)
		expect(second).not.toBe(first)
		expect(second).toStrictEqual(first)
	})

	it('plays its cycle round', () => {
		const samples = bed(CYCLE_MS * 2)
		const cycle = sample_at(CYCLE_MS)

		expect(samples.subarray(cycle)).toStrictEqual(samples.subarray(0, cycle))
	})

	it('closes the flutter’s gate fully between bursts: silent where only the lower tone sounds', () => {
		const samples = bed(CYCLE_MS)

		// The first step's 4.72 kHz gate: 161 cycles a period, open for 0.43 of it; the upper layer
		// silent over its first step.
		expect(loudest_between(samples, 0, 14)).toBeGreaterThan(0.5)
		expect(loudest_between(samples, 15.5, 29.5)).toBe(0)
	})
})

describe('run_board_sound_skynet_hud.vision_cues', () => {
	it('starts the vision’s tone the film’s lag after the cut and holds it to the event’s end', () => {
		const [cue] = vision_cues(2000)
		const samples = run_board_sound_voice.sound_samples(cue?.sound ?? { peak: 0, layers: [] })

		expect(cue?.at_ms).toBe(130)
		expect(ms_in(samples.length)).toBe(2000 - 130)
	})

	it('sits at its level beside the typing by default, its two lines together', () => {
		expect(vision_cues(1000)[0]?.sound.peak).toBeCloseTo(0.012 * 1.4, 10)
	})

	it('plays from another start at a scene’s own level where given', () => {
		const [cue] = vision_cues(1000, 300, 0.0005)

		expect([cue?.at_ms, cue?.sound.peak]).toStrictEqual([300, 0.0005])
	})

	it('holds a ~3.97 kHz line with an ~8.48 kHz line beside it', () => {
		const [lower, upper] = vision_cues(1000)[0]?.sound.layers ?? []

		expect(lower).toStrictEqual([{ tone: { hz: 3970, ms: 870, wave: 'sine' } }])
		expect(upper).toHaveLength(1)
	})

	it('holds nothing for an event shorter than the lag', () => {
		const [cue] = vision_cues(100)

		expect(cue?.sound.layers[0]).toStrictEqual([{ tone: { hz: 3970, ms: 0, wave: 'sine' } }])
	})
})
