import { run_board_theme_codec_ending } from '#scripts/run/board/theme/codec/run-board-theme-codec-ending'
import { run_board_theme_codec_opening } from '#scripts/run/board/theme/codec/run-board-theme-codec-opening'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_codec_calls } from './run-board-sound-codec-calls'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import { run_board_sound_codec_measured, type Measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_over } from './run-board-sound-codec-over'
import { run_board_sound_codec_source, type Source } from './run-board-sound-codec-source'
import { run_board_sound_codec_source_confirm } from './run-board-sound-codec-source-confirm'
import { run_board_sound_codec_source_opening } from './run-board-sound-codec-source-opening'
import { run_board_sound_codec_source_over } from './run-board-sound-codec-source-over'
import { run_board_sound_palettes_codec } from './run-board-sound-palettes-codec'
import type { Cue } from './run-board-sound-score'
import type { Sound } from './run-board-sound-voice'

// The codec palette: its OPENING on the picture's steps, its NOTICE's countdown a second apart, and
// its ENDING the link lost by default or, under `JOSH_BOARD_CODEC_ENDING=signoff`, the previous one
// keyed apart; each OPENING and ENDING sound measured or a source model as the user picked by ear.

const { CODEC, CODEC_VARIANTS } = run_board_sound_palettes_codec
const { MG_DIAL, MG_OPEN } = run_board_theme_codec_opening
const { MG_END } = run_board_theme_codec_ending
const { TICK_MS } = run_board_theme_host_state
const BEAT_MS = 1000
const OVER_CUES_MS = [0, 3360, 4880]
// The OPENING's cues at the call's peak, its whine under it; the ENDING's whine, call and shot.
const CALL_PEAK = 0.16
const WHINE_PEAK = 0.11
const OVER_PEAKS = [0.14, 0.064, 0.22]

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

describe('run_board_sound_palettes_codec final mix', () => {
	const opening = CODEC.opening_cues ?? []
	const ending = CODEC.ending_cues ?? []
	const dial = MG_DIAL.selects.length + 1

	it('plays the dial’s confirm-on and every select as measured', () => {
		const [confirm_on, ...selects] = opening.slice(0, dial)

		expect(confirm_on?.sound).toEqual(
			measured_sound(run_board_sound_codec_dial.CONFIRM_ON, confirm_on),
		)
		expect(selects.map(({ sound }) => sound)).toEqual(
			selects.map((select) => measured_sound(run_board_sound_codec_dial.SELECT, select)),
		)
	})

	it('plays the confirm as it locks, the call and the whines as source models', () => {
		const [confirm, enter, , whine] = opening.slice(dial)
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

	it('plays every OPENING and ENDING cue at the call’s, the whines’ and the shot’s peaks', () => {
		expect(peaks(opening)).toEqual([
			...Array.from({ length: dial + 3 }, () => CALL_PEAK),
			WHINE_PEAK,
		])
		expect(peaks(ending)).toEqual(OVER_PEAKS)
	})
})

// The OPENING's cues but the confirm-on, first, and the confirm as it locks, at `confirm_at`.
function but_confirms(cues: ReadonlyArray<Cue>, confirm_at: number): Array<Cue> {
	return cues.filter((_, index) => index !== 0 && index !== confirm_at)
}

describe('run_board_sound_palettes_codec SOUND 2', () => {
	const opening = CODEC.opening_cues ?? []
	const second = CODEC_VARIANTS['2']
	const next = second?.opening_cues ?? []
	const confirm_at = MG_DIAL.selects.length + 1
	// The new confirm-on and the confirm as it locks over the call's peak, at the scene's level.
	const NEXT_PEAKS = [CALL_PEAK * 1.349, CALL_PEAK * 1.084]

	it('plays the new confirm for the confirm-on and the confirm as it locks, at the scene’s levels', () => {
		const confirms = [next[0], next[confirm_at]]

		expect(confirms.map((cue) => cue?.sound)).toEqual(
			confirms.map((cue) => source_sound(run_board_sound_codec_source_confirm.CONFIRM_NEXT, cue)),
		)
		expect(peaks(confirms.flatMap((cue) => (cue === undefined ? [] : [cue])))).toEqual(NEXT_PEAKS)
	})

	it('keeps every other OPENING cue and the ENDING as SOUND 1 has them', () => {
		expect(times(next)).toEqual(times(opening))
		expect(but_confirms(next, confirm_at)).toEqual(but_confirms(opening, confirm_at))
		expect(second?.ending_cues).toEqual(CODEC.ending_cues)
	})

	it('is a palette of its own name, its NOTICE and ROW as SOUND 1 has them', () => {
		expect(second?.name).toBe('codec-2')
		expect(second?.notice).toEqual(CODEC.notice)
		expect(second?.row).toEqual(CODEC.row)
	})
})

describe('run_board_sound_palettes_codec SOUND 2 — the PROGRESS end', () => {
	const { CLOSE, CLOSE_TOP } = run_board_sound_codec_calls
	const second = CODEC_VARIANTS['2']
	const PROGRESS_PEAK = 0.09

	it('plays the CLOSE with its top at the PROGRESS peak, SOUND 1 keeping the CLOSE', () => {
		expect(second?.progress_end).toEqual(
			run_board_sound_codec_measured.sound_of(CLOSE_TOP, PROGRESS_PEAK),
		)
		expect(CODEC.progress_end).toEqual(
			run_board_sound_codec_measured.sound_of(CLOSE, PROGRESS_PEAK),
		)
	})

	it('rings on for its faded tail, longer than SOUND 1', () => {
		expect(second?.progress_ring_ms).toBeGreaterThan(CODEC.progress_ring_ms ?? 0)
	})

	it('adds only the top and the fade to the CLOSE', () => {
		expect(CLOSE_TOP.lines).toBe(CLOSE.lines)
		expect(CLOSE_TOP.noise.knots.at(-1)).toEqual([790, 0])
		expect(CLOSE_TOP.upper?.spectrum.every(([low]) => low >= 10_000)).toBe(true)
	})
})
