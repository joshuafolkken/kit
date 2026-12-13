import { run_board_theme_codec_opening } from '#scripts/run/board/theme/codec/run-board-theme-codec-opening'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { describe, expect, it } from 'vitest'
import { run_board_sound_palettes_codec } from './run-board-sound-palettes-codec'
import type { Cue, Palette } from './run-board-sound-score'

// The codec palette: its OPENING on the picture's steps, its NOTICE's countdown a second apart, and
// its ENDING the link lost; every cue at the scene's level, and the sound demo's sounds in the user's
// order. The rendered sounds themselves are pinned by the score goldens.

const { CODEC, CODEC_VARIANTS, SOUND_ORDER } = run_board_sound_palettes_codec
const { MG_DIAL, MG_OPEN } = run_board_theme_codec_opening
const { TICK_MS } = run_board_theme_host_state
const BEAT_MS = 1000
// The ENDING's whine, call, shot, JOSH_1 and JOSH_2, on every sound set.
const OVER_CUES_MS = [0, 3360, 5350, 3690, 4760]
const CALL_PEAK = 0.16
const CONFIRM_PEAK = CALL_PEAK * 0.989
const HISS_PEAK = 0.23
const WHINE_PEAK = 0.078
const DROP_PEAK = 0.12
const OVER_PEAKS = [0.14, 0.064, 0.22, 0.27, 0.27]
// The NOTICE's alert cues before its countdown: the blackout's tone, the alert and its whine.
const ALERT_CUES = 3
const PROGRESS_RING_MS = 790

function times(cues: ReadonlyArray<Cue> | undefined): Array<number> {
	return (cues ?? []).map(({ at_ms }) => at_ms)
}

function peaks(cues: ReadonlyArray<Cue> | undefined): Array<number> {
	return (cues ?? []).map(({ sound }) => sound.peak)
}

function cue_times(palette: Palette): Array<Array<number>> {
	return [palette.opening_cues, palette.ending_cues, palette.notice.cues].map((list) => times(list))
}

describe('run_board_sound_palettes_codec', () => {
	it('plays the OPENING on the dial and the call steps', () => {
		expect(times(CODEC.opening_cues)).toEqual([
			0,
			MG_OPEN.call * TICK_MS,
			...MG_DIAL.selects.map(({ at_ms }) => at_ms),
			MG_DIAL.confirm.at_ms,
			MG_OPEN.ptt * TICK_MS,
			MG_OPEN.open * TICK_MS,
			MG_OPEN.sweep * TICK_MS,
		])
	})

	it('beats the countdown a second apart before the radar clears', () => {
		const beats = times(CODEC.notice.cues).slice(ALERT_CUES, -1)

		const gaps = beats.slice(1).map((at, index) => at - (beats[index] ?? 0))

		expect(beats.length).toBeGreaterThan(1)
		expect(new Set(gaps)).toEqual(new Set([BEAT_MS]))
	})

	it('ends with the link lost: the whine, the call and the shot, then silence', () => {
		expect(CODEC.name).toBe('codec')
		expect(times(CODEC.ending_cues)).toEqual(OVER_CUES_MS)
		expect(peaks(CODEC.ending_cues)).toEqual(OVER_PEAKS)
		expect(CODEC.vanish.peak).toBe(0)
	})
})

describe('run_board_sound_palettes_codec levels', () => {
	it('plays the OPENING at the confirms’, the call’s, the static’s and the whine’s levels', () => {
		const selects = MG_DIAL.selects.map(() => CALL_PEAK)

		expect(peaks(CODEC.opening_cues)).toEqual([
			DROP_PEAK,
			CONFIRM_PEAK,
			...selects,
			CONFIRM_PEAK,
			CALL_PEAK,
			HISS_PEAK,
			WHINE_PEAK,
		])
	})

	it('rings the PROGRESS’s close on for its faded tail', () => {
		expect(CODEC.progress_ring_ms).toBe(PROGRESS_RING_MS)
	})
})

describe('run_board_sound_palettes_codec sound demo', () => {
	it('plays every sound alone, in the user’s order', () => {
		expect([...(CODEC.sounds?.keys() ?? [])]).toEqual(SOUND_ORDER)
	})

	it('plays no sound of the demo silent', () => {
		const silent = SOUND_ORDER.filter((name) => (CODEC.sounds?.get(name)?.().peak ?? 0) === 0)

		expect(silent).toEqual([])
	})
})

describe('run_board_sound_palettes_codec variants', () => {
	it('has SOUND 2 and SOUND 3 alone past SOUND 1, each under a name of its own', () => {
		expect(Object.keys(CODEC_VARIANTS)).toStrictEqual(['2', '3'])
		expect(Object.values(CODEC_VARIANTS).map(({ name }) => name)).toEqual(['codec-2', 'codec-3'])
	})

	it("plays every variant's cue at SOUND 1's moment and level", () => {
		for (const palette of Object.values(CODEC_VARIANTS)) {
			expect(cue_times(palette)).toEqual(cue_times(CODEC))
			expect(peaks(palette.ending_cues)).toEqual(OVER_PEAKS)
		}
	})
})
