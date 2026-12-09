import { run_board_theme_codec_ending } from '#scripts/run/board/theme/codec/run-board-theme-codec-ending'
import { run_board_theme_codec_opening } from '#scripts/run/board/theme/codec/run-board-theme-codec-opening'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_codec_calls } from './run-board-sound-codec-calls'
import { run_board_sound_codec_measured, type Measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_over } from './run-board-sound-codec-over'
import { run_board_sound_codec_source, type Source } from './run-board-sound-codec-source'
import { run_board_sound_codec_source_opening } from './run-board-sound-codec-source-opening'
import { run_board_sound_codec_source_over } from './run-board-sound-codec-source-over'
import { run_board_sound_palettes_codec } from './run-board-sound-palettes-codec'
import type { Cue } from './run-board-sound-score'
import type { Sound } from './run-board-sound-voice'

// The codec palette: its OPENING on the picture's steps, its NOTICE's countdown a second apart, and
// its ENDING the link lost by default or, under `JOSH_BOARD_CODEC_ENDING=signoff`, the previous one
// keyed apart.

const { CODEC } = run_board_sound_palettes_codec
const { MG_DIAL, MG_OPEN } = run_board_theme_codec_opening
const { MG_END } = run_board_theme_codec_ending
const { TICK_MS } = run_board_theme_host_state
const BEAT_MS = 1000
const OVER_CUES_MS = [0, 3360, 4880]

function times(cues: ReadonlyArray<Cue> | undefined): Array<number> {
	return (cues ?? []).map(({ at_ms }) => at_ms)
}

async function signed_off(): Promise<typeof CODEC> {
	vi.stubEnv('JOSH_BOARD_CODEC_ENDING', 'signoff')
	vi.resetModules()
	const module = await import('./run-board-sound-palettes-codec')

	return module.run_board_sound_palettes_codec.CODEC
}

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('run_board_sound_palettes_codec', () => {
	it('plays the OPENING on the dial and the call steps', () => {
		expect(times(CODEC.opening_cues)).toEqual([
			0,
			...MG_DIAL.selects.map(({ at_ms }) => at_ms),
			MG_DIAL.confirm.at_ms,
			MG_OPEN.ptt * TICK_MS,
			MG_OPEN.open * TICK_MS,
			MG_OPEN.sweep * TICK_MS,
		])
	})

	it('beats the countdown a second apart before the radar clears', () => {
		const beats = times(CODEC.notice.cues).slice(0, -1)

		const gaps = beats.slice(1).map((at, index) => at - (beats[index] ?? 0))

		expect(beats.length).toBeGreaterThan(1)
		expect(new Set(gaps)).toEqual(new Set([BEAT_MS]))
	})

	it('ends with the link lost by default, keyed as the plain ENDING', () => {
		expect(CODEC.name).toBe('codec')
		expect(times(CODEC.ending_cues)).toEqual(OVER_CUES_MS)
		expect(CODEC.ending_variant).toBeUndefined()
		expect(CODEC.vanish.peak).toBe(0)
	})

	it('plays the previous ENDING under signoff, keyed apart', async () => {
		const codec = await signed_off()

		expect(times(codec.ending_cues)).toEqual([0, MG_END.close * TICK_MS])
		expect(codec.ending_variant).toBe('signoff')
		expect(codec.vanish.peak).toBeGreaterThan(0)
	})
})

function peaks(cues: ReadonlyArray<Cue> | undefined): Array<number> {
	return (cues ?? []).map(({ sound }) => sound.peak)
}

const SOURCE_OPENING = run_board_sound_codec_source_opening
const SOURCE_OVER = run_board_sound_codec_source_over

// `source` at the peak `cue` plays it at.
function source_sound(source: Source, cue: Cue | undefined): Sound {
	return run_board_sound_codec_source.sound_of(source, cue?.sound.peak ?? 0)
}

// `measured` at the peak `cue` plays it at.
function measured_sound(measured: Measured, cue: Cue | undefined): Sound {
	return run_board_sound_codec_measured.sound_of(measured, cue?.sound.peak ?? 0)
}

describe('run_board_sound_palettes_codec sound variant 2', () => {
	const two = CODEC.part_variants?.['2'] ?? { opening_cues: [], ending_cues: [] }
	const [first_one] = CODEC.opening_cues ?? []

	it('plays its source models on the same times and peaks as the measured lines', () => {
		expect(times(two.opening_cues)).toEqual(times(CODEC.opening_cues))
		expect(times(two.ending_cues)).toEqual(OVER_CUES_MS)
		expect(peaks(two.opening_cues)).toEqual(peaks(CODEC.opening_cues))
		expect(peaks(two.ending_cues)).toEqual(peaks(CODEC.ending_cues))
		expect(two.opening_cues[0]?.sound).not.toEqual(first_one?.sound)
	})

	it('differs from 1 only in the dial’s confirm-on and select', () => {
		const one = CODEC.opening_cues ?? []
		const dial = 1 + MG_DIAL.selects.length

		expect(two.opening_cues[1]?.sound).not.toEqual(one[1]?.sound)
		expect(two.opening_cues.slice(dial)).toEqual(one.slice(dial))
		expect(two.ending_cues).toEqual(CODEC.ending_cues)
	})
})

describe('run_board_sound_palettes_codec decided parts', () => {
	const opening = CODEC.opening_cues ?? []
	const ending = CODEC.ending_cues ?? []
	const decided = MG_DIAL.selects.length + 1

	it('plays the tonal confirm, call and whines as source models', () => {
		const [confirm, enter, , whine] = opening.slice(decided)
		const [over_whine] = ending

		expect(confirm?.sound).toEqual(source_sound(SOURCE_OPENING.CONFIRM, confirm))
		expect(enter?.sound).toEqual(source_sound(SOURCE_OPENING.ENTER, enter))
		expect(whine?.sound).toEqual(source_sound(SOURCE_OPENING.WHINE, whine))
		expect(over_whine?.sound).toEqual(source_sound(SOURCE_OVER.OVER_WHINE, over_whine))
	})

	it('plays the noise-main static and shot as measured', () => {
		const hiss = opening.at(-2)
		const bang = ending.at(-1)

		expect(hiss?.sound).toEqual(measured_sound(run_board_sound_codec_calls.HISS, hiss))
		expect(bang?.sound).toEqual(measured_sound(run_board_sound_codec_over.BANG, bang))
	})

	it('keeps the previous ENDING measured under signoff', async () => {
		const codec = await signed_off()

		expect(codec.part_variants?.['2']?.ending_cues).toEqual(codec.ending_cues)
	})
})
