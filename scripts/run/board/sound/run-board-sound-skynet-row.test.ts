import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { describe, expect, it } from 'vitest'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'
import { run_board_sound_skynet_row } from './run-board-sound-skynet-row'

// The skynet ROW from T2's bar scene, the biker analysed: the blip at the film's times and count, the
// ~715 Hz tone under the typing with its gap, the MATCH with the tone ringing on. Computed in memory.

const { RING_MS, ROW_DURING, ROW_END, ROW_START, ROW_VISION, row_beats } =
	run_board_sound_skynet_row
const { crossings, loudest_between, ms_in, ms_of_sound } = run_board_sound_skynet_fixture
const { TICK_MS } = run_board_theme_host_state

describe('run_board_sound_skynet_row blips', () => {
	it('starts the row on a blip and lays six more at the film’s times', () => {
		const beats = row_beats()

		expect(beats.map(({ at_ms }) => at_ms)).toStrictEqual([419, 832, 1257, 1664, 2084, 2457])
		expect(beats.every(({ sound }) => sound === ROW_START)).toBe(true)
	})

	it('spaces the blips as measured: ~0.42 s, a little uneven, the last coming early', () => {
		const times = [0, ...row_beats().map(({ at_ms }) => at_ms)]
		const spacing = times.slice(1).map((at_ms, index) => at_ms - (times[index] ?? 0))

		expect(spacing).toStrictEqual([419, 413, 425, 407, 420, 373])
	})

	it('lasts a blip to its noise’s broad last burst, at the ROW’s loudness', () => {
		expect(ms_of_sound(ROW_START)).toBe(146)
		expect(ROW_START.peak).toBe(0.11)
	})
})

describe('run_board_sound_skynet_row tone', () => {
	it('holds the tone through the typing: ~713 Hz, a gap, then ~719 Hz', () => {
		const tone = ROW_DURING.own(3000)

		expect(ms_in(tone.length)).toBe(3000)
		expect(crossings(tone, 0, 1000)).toBeCloseTo(2 * 713, -1)
		expect(loudest_between(tone, 1551, 1649)).toBe(0)
		expect(crossings(tone, 2000, 3000)).toBeCloseTo(2 * 719, -1)
	})

	it('sets the tone under the blip’s first tone and the vision far under the tone', () => {
		// The blip's loudest sample against its first tone's held level, and the tone over that tone.
		expect(ROW_DURING.peak).toBeCloseTo((0.11 / 2.885) * 0.8, 12)
		expect(ROW_VISION / ROW_DURING.peak).toBeCloseTo(0.056 * 1.4, 12)
		expect(ROW_DURING.from_gain).toBe(1)
	})
})

describe('run_board_sound_skynet_row end', () => {
	it('rings the tone on past the MATCH for the ROW screen’s 24 ticks', () => {
		expect(RING_MS).toBe(24 * TICK_MS)
		expect(ms_of_sound(ROW_END)).toBe(RING_MS)
	})

	it('plays the MATCH as the typed end does, at the ROW’s loudness', () => {
		const { TYPED_END } = run_board_sound_skynet_film

		expect(ROW_END.layers.slice(0, TYPED_END.layers.length)).toStrictEqual(TYPED_END.layers)
		expect(ROW_END.layers).toHaveLength(TYPED_END.layers.length + 1)
		expect(ROW_END.peak).toBe(ROW_START.peak)
	})
})
