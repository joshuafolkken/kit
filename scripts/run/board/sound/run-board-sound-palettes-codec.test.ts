import { run_board_theme_codec_ending } from '#scripts/run/board/theme/codec/run-board-theme-codec-ending'
import { run_board_theme_codec_opening } from '#scripts/run/board/theme/codec/run-board-theme-codec-opening'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_codec_calls } from './run-board-sound-codec-calls'
import { run_board_sound_codec_console_map } from './run-board-sound-codec-console-map'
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

const { CODEC } = run_board_sound_palettes_codec
const { MG_DIAL, MG_OPEN } = run_board_theme_codec_opening
const { MG_END } = run_board_theme_codec_ending
const { TICK_MS } = run_board_theme_host_state
const BEAT_MS = 1000
const OVER_CUES_MS = [0, 3360, 4880]
// The OPENING's cues at the call's peak, its whine under it; the ENDING's whine, call and shot.
const CALL_PEAK = 0.16
const WHINE_PEAK = 0.11
const OVER_PEAKS = [0.14, 0.064, 0.22]
// The confirm-on and the confirm as it locks over the call's peak, at the scene's level.
const CONFIRM_PEAKS = [CALL_PEAK * 1.349, CALL_PEAK * 1.084]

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

describe('run_board_sound_palettes_codec confirms', () => {
	const opening = CODEC.opening_cues ?? []
	const dial = MG_DIAL.selects.length + 1

	it('plays the inventory menu’s confirm for both confirms, at the scene’s levels', () => {
		const confirms = [opening[0], opening[dial]]

		expect(confirms.map((cue) => cue?.sound)).toEqual(
			confirms.map((cue) => source_sound(run_board_sound_codec_source_confirm.CONFIRM_NEXT, cue)),
		)
		expect(confirms.map((cue) => cue?.sound.peak)).toEqual(CONFIRM_PEAKS)
	})
})

describe('run_board_sound_palettes_codec final mix', () => {
	const opening = CODEC.opening_cues ?? []
	const ending = CODEC.ending_cues ?? []
	const dial = MG_DIAL.selects.length + 1

	it('plays every select of the dial as measured', () => {
		const selects = opening.slice(1, dial)

		expect(selects.map(({ sound }) => sound)).toEqual(
			selects.map((select) => measured_sound(run_board_sound_codec_dial.SELECT, select)),
		)
	})

	it('plays the call and the whines as source models', () => {
		const [, enter, , whine] = opening.slice(dial)
		const [over_whine] = ending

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

	it('plays every other OPENING and ENDING cue at the call’s, the whines’ and the shot’s peaks', () => {
		const others = opening.filter((_, index) => index !== 0 && index !== dial)

		expect(peaks(others)).toEqual([
			...Array.from({ length: dial + 1 }, () => CALL_PEAK),
			WHINE_PEAK,
		])
		expect(peaks(ending)).toEqual(OVER_PEAKS)
	})
})

describe('run_board_sound_palettes_codec the PROGRESS end', () => {
	const { CLOSE, CLOSE_TOP } = run_board_sound_codec_calls
	const PROGRESS_PEAK = 0.09

	it('plays the CLOSE with its top at the PROGRESS peak, ringing on for its faded tail', () => {
		expect(CODEC.progress_end).toEqual(
			run_board_sound_codec_measured.sound_of(CLOSE_TOP, PROGRESS_PEAK),
		)
		expect(CODEC.progress_ring_ms).toBeGreaterThan(0)
	})

	it('adds only the top and the fade to the CLOSE', () => {
		expect(CLOSE_TOP.lines).toBe(CLOSE.lines)
		expect(CLOSE_TOP.noise.knots.at(-1)).toEqual([790, 0])
		expect(CLOSE_TOP.upper?.spectrum.every(([low]) => low >= 10_000)).toBe(true)
	})
})

describe('run_board_sound_palettes_codec variants', () => {
	const { CODEC_VARIANTS } = run_board_sound_palettes_codec
	const { CLOSE_TOP } = run_board_sound_codec_calls
	const PROGRESS_PEAK = 0.09

	it('plays SOUND 2 as SOUND 1 under a name of its own', () => {
		expect(CODEC_VARIANTS['2']).toEqual({ ...CODEC, name: 'codec-2' })
	})

	it("plays SOUND 3 on the console, every cue at SOUND 1's moment", () => {
		const third = CODEC_VARIANTS['3'] ?? CODEC
		const cues = [third.opening_cues, third.ending_cues, third.notice.cues]
		const first_cues = [CODEC.opening_cues, CODEC.ending_cues, CODEC.notice.cues]

		expect(third.name).toBe('codec-3')
		expect(third.progress_end).toEqual(
			run_board_sound_codec_console_map.measured_sound(CLOSE_TOP, PROGRESS_PEAK),
		)
		expect(cues.map((list) => times(list))).toEqual(first_cues.map((list) => times(list)))
	})

	it("plays SOUND 4, the PCM candidates, under a name of its own at SOUND 2's moments", () => {
		const fourth = CODEC_VARIANTS['4'] ?? CODEC
		const second = CODEC_VARIANTS['2'] ?? CODEC

		expect(fourth.name).toBe('codec-4')
		expect(times(fourth.ending_cues)).toEqual(times(second.ending_cues))
	})
})
