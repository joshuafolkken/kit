import { run_board_theme_codec_ending } from '#scripts/run/board/theme/codec/run-board-theme-codec-ending'
import { run_board_theme_codec_opening } from '#scripts/run/board/theme/codec/run-board-theme-codec-opening'
import { run_board_theme_codec_over } from '#scripts/run/board/theme/codec/run-board-theme-codec-over'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_sound_codec } from './run-board-sound-codec'
import { run_board_sound_codec_calls } from './run-board-sound-codec-calls'
import { run_board_sound_codec_console } from './run-board-sound-codec-console'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import {
	run_board_sound_codec_instruments,
	type ChipCues,
	type Fitted,
} from './run-board-sound-codec-instruments'
import { run_board_sound_codec_items } from './run-board-sound-codec-items'
import { run_board_sound_codec_measured, type Measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_menu } from './run-board-sound-codec-menu'
import { run_board_sound_codec_msx } from './run-board-sound-codec-msx'
import { run_board_sound_codec_over } from './run-board-sound-codec-over'
import { run_board_sound_codec_psg } from './run-board-sound-codec-psg'
import { run_board_sound_codec_source, type Source } from './run-board-sound-codec-source'
import { run_board_sound_codec_source_confirm } from './run-board-sound-codec-source-confirm'
import { run_board_sound_codec_source_opening } from './run-board-sound-codec-source-opening'
import { run_board_sound_codec_source_over } from './run-board-sound-codec-source-over'
import { run_board_sound_codec_spu, type ChipNote, type Coding } from './run-board-sound-codec-spu'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import type { Cue, Palette } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice, type Bed, type Sound } from './run-board-sound-voice'

// The codec board's palette: every sound rebuilt from the user's clips (`run-board-sound-codec-*.ts`),
// each laid on the moment its picture draws, the times read from the theme's own time lines.
// The OPENING, the user's call scene (uTocTDcE0PY 10.48-15.75 s): the confirm as the codec comes on,
// a select on each step of the dial, the confirm as it locks, the calling rung longer twice as PTT
// flashes, the static as the frame opens and the codec closes to a line, and right after it the
// codec's opening whine as the sweep brings the board up; no typed end.
// A NOTICE reproduces the alert scene, its own sounds only: the alert (DVmL_6XyVhE 1.04 s, on the
// SPU) as ALERT flashes, then the countdown (t1RhdhA-ygM 0.69 s, the user's pick for the bed) a beat a second on
// the trace bars' second, then the radar clearing (Metal Gear Solid 2, 8twQWh_XpTs 5.03 s, the user's
// pick for the close) as the NOTICE ends; the peak stays silent. A ROW: the MSX
// Metal Gear's trill and glide (E-9T5MpXftg 14.85 s, the user's pick) as the contact comes in, the
// main menu's rush (its clean take, l-IY1zkMbXM 102.90 s) as it settles. A PROGRESS: the codec closing as its call ends. The ENDING, the game over (l-IY1zkMbXM 73.70 s): its whine (syYug2rV1qQ 1.07 s) as the
// flare comes in, the call coming in as CALLBACK lights, the shot (l-IY1zkMbXM 78.58 s); the previous
// ending (`JOSH_BOARD_CODEC_ENDING=signoff`) keeps the main menu's flutter (qbWCYrofB64 6.81 s), the
// codec closing and putting an item down (GtivnpsI3R8 1.26 s). IDLE stays silent.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its levels */

const { sound_of } = run_board_sound_codec_measured
const { CLOSE, CLOSE_TOP, HISS } = run_board_sound_codec_calls
const { SELECT } = run_board_sound_codec_dial
const { BANG } = run_board_sound_codec_over
const { CONFIRM_LOCK, CONFIRM_NEXT } = run_board_sound_codec_source_confirm
const { FIRST_VARIANT, SECOND_VARIANT, THIRD_VARIANT } = run_board_sound_codec_variant
// The OPENING's and the game over's sounds as SOUND 1 plays them (2026-12-09): the dial's select, the
// static and the shot as measured lines; both confirms the inventory menu's, the call's ring and both
// whines as source models (`run-board-sound-codec-source.ts`). The user's rule (2026-12-09): SPU
// first; every PS1 or PS2 cue plays on the SPU (`spu_render`); where the SPU version is worse, the
// SPU version is improved; a measured version is never kept as its fallback.
const MEASURED_PARTS = { BANG, HISS, SELECT }
const SOURCE_PARTS = {
	...run_board_sound_codec_source_opening,
	...run_board_sound_codec_source_over,
	CONFIRM_ON: CONFIRM_NEXT,
	CONFIRM: CONFIRM_LOCK,
}
type Part = keyof typeof MEASURED_PARTS | keyof typeof SOURCE_PARTS

function is_measured(name: Part): name is keyof typeof MEASURED_PARTS {
	return Object.hasOwn(MEASURED_PARTS, name)
}

// How a variant plays its data: a measured sound and a source, each at `peak`, as itself or as a
// fitted cue's notes on the console (`run-board-sound-codec-console.ts`); a decided SPU cue's chip
// notes at `peak`, their samples stored as the variant stores them; the alert's chip notes it plays.
interface Render {
	measured: (measured: Measured, peak: number) => Sound
	source: (source: Source, peak: number) => Sound
	chips: (chips: ReadonlyArray<ChipNote>, peak: number) => Sound
	alert: ReadonlyArray<ChipNote>
}

// How every sound set stores the SPU's samples: ADPCM, as a PS1's are. The `pcm` coding
// (`run-board-sound-codec-spu.ts` → `Coding`) is kept for a later player's ADPCM noise ON/OFF option;
// no sound set plays it since its slot was dropped (the user, 2026-12-10).
const SPU_CODING: Coding = 'adpcm'

// Chip notes at `peak`, their samples stored under SPU_CODING (`run-board-sound-codec-spu.ts`).
function spu_chips(chips: ReadonlyArray<ChipNote>, peak: number): Sound {
	return run_board_sound_codec_spu.notes_sound(chips, peak, SPU_CODING)
}

const { CANDIDATES, CHIP_CANDIDATES, CHIP_EXPERIMENTS, DECIDED, DECIDED_CHIPS, EXPERIMENT_ALERT } =
	run_board_sound_codec_instruments
const DATA_RENDER: Render = {
	measured: sound_of,
	source: run_board_sound_codec_source.sound_of,
	chips: spu_chips,
	alert: DECIDED_CHIPS.ALERT,
}

// `fallback` with each cue `fitted` holds played as its fitted notes on the console.
function fitted_render(fitted: Fitted, fallback: Render): Render {
	function notes_or<Data extends Measured | Source>(
		play: (data: Data, peak: number) => Sound,
	): (data: Data, peak: number) => Sound {
		return function played(data: Data, peak: number): Sound {
			const notes = fitted.get(data)

			if (notes === undefined) return play(data, peak)

			return run_board_sound_codec_console.sound_of(notes, peak)
		}
	}

	return { ...fallback, measured: notes_or(fallback.measured), source: notes_or(fallback.source) }
}

// `fallback` with each MSX cue the PSG holds played on the chip (`run-board-sound-codec-psg.ts`).
function chip_render(fallback: Render): Render {
	function played(measured: Measured, peak: number): Sound {
		const chip = run_board_sound_codec_psg.CHIPS.get(measured)

		if (chip === undefined) return fallback.measured(measured, peak)

		return run_board_sound_codec_psg.sound_of(chip, peak)
	}

	return { ...fallback, measured: played }
}

// SOUND 1 plays the decided cues, the MSX cues on the PSG and the alert on the SPU, its samples ADPCM
// (both decided, the user approved by ear 2026-12-09); the other sound sets play SOUND 1 with every
// undecided fitted cue (`spu_render`).
const FIRST_RENDER = chip_render(fitted_render(DECIDED, DATA_RENDER))
const FITTED_RENDER = fitted_render(CANDIDATES, FIRST_RENDER)

// `play`, but a cue `cues` fits on the SPU played as its chip notes, their samples stored under
// SPU_CODING (`run-board-sound-codec-spu.ts`).
function chips_or<Data extends Measured | Source>(
	play: (data: Data, peak: number) => Sound,
	cues: ChipCues,
): (data: Data, peak: number) => Sound {
	return function played(data: Data, peak: number): Sound {
		const chips = cues.get(data)

		if (chips === undefined) return play(data, peak)

		return spu_chips(chips, peak)
	}
}

// SOUND 1 with every undecided fitted cue (FITTED_RENDER), each PS1 cue `cues` fits on the SPU,
// measured or source, and each decided SPU cue played on the chip, its samples stored under
// SPU_CODING; the alert `alert`.
function spu_render(cues: ChipCues, alert = DECIDED_CHIPS.ALERT): Render {
	return {
		measured: chips_or(FITTED_RENDER.measured, cues),
		source: chips_or(FITTED_RENDER.source, cues),
		chips: spu_chips,
		alert,
	}
}

// The candidates play the PS1 cues fitted on the SPU; the experiments the candidates with each
// experiment's chip notes in place of the cue it tries, the alert too (EXPERIMENT_ALERT).
const CANDIDATE_RENDER = spu_render(CHIP_CANDIDATES)
const EXPERIMENT_RENDER = spu_render(CHIP_EXPERIMENTS, EXPERIMENT_ALERT)

// A part's sound, named, at `peak`.
type Play = (name: Part, peak: number) => Sound

// The parts as `render` plays them.
function play_of(render: Render): Play {
	return function play(name: Part, peak: number): Sound {
		if (is_measured(name)) return render.measured(MEASURED_PARTS[name], peak)

		return render.source(SOURCE_PARTS[name], peak)
	}
}

const { COUNTDOWN, DROP, RADAR_CLEAR } = run_board_sound_codec_items
const { QB3, QB5 } = run_board_sound_codec_menu
const { TRILL } = run_board_sound_codec_msx
const { NOTICE_END, PEAK_TICKS, TICK_MS, TRACE_END, TRACE_EVERY } = run_board_theme_host_state
const { MG_DIAL, MG_OPEN } = run_board_theme_codec_opening
const { MG_END } = run_board_theme_codec_ending
const { SIGN_OFF, is_sign_off } = run_board_theme_codec_over

const SILENT: Sound = { peak: 0, layers: [] }
const QUIET: Bed = { peak: 0, from_gain: 1 }
const NOTICE_PEAK = 0.22
const ROW_PEAK = 0.11
const PROGRESS_PEAK = 0.09
const CALL_PEAK = 0.16
// The OPENING's whine under the call, as the clean clip has it (pEarkcns2rk): its peak 3 dB below the
// call's (5.6 dB by each one's loudest short window), so the call's peak less 3 dB.
const OPENING_WHINE_PEAK = 0.11
// The candidates' whine on the SPU at the clean clip's level against the call's ring (pEarkcns2rk, by
// each one's loudest short window), SOUND 2, 3 and 4 alike.
const CANDIDATE_WHINE_PEAK = 0.078
// The candidates' static on the SPU at the call scene's level against its select (uTocTDcE0PY, by each
// one's loudest short window above the music); SOUND 1 keeps its decided level.
const HISS_PEAK = 0.23
// SOUND 1's confirms, each at the call scene's level against its select by the loudest short window
// (uTocTDcE0PY), raised over the call's peak by what the inventory menu's confirm rendered at that peak
// stands short of it (scratch codec-confirm2 `balance.ts`, 2026-12-09).
const FIRST_CONFIRM_ON_PEAK = CALL_PEAK * 1.349
const FIRST_CONFIRM_PEAK = CALL_PEAK * 1.084
// The candidates' confirms, the SPU's chip, both 1.0 dB over the select as the clip has them
// (uTocTDcE0PY, by each one's loudest short window); SOUND 1 keeps its decided levels.
const CANDIDATE_CONFIRM_PEAK = CALL_PEAK * 0.989
const PART_PEAK = 0.12
// The previous ENDING's flutter, under the parts' level.
const QB3_PEAK = PART_PEAK * 0.8
// The game over's shot is the ENDING's loudest, at the notice's peak.
const OVER_BANG_PEAK = 0.22
const OVER_WHINE_PEAK = 0.14
const OVER_CALL_PEAK = 0.064
// The call's and the shot's starts after the whine (77.06 and 78.58 s against 73.70 s).
const OVER_CALL_MS = 3360
const OVER_BANG_MS = 4880
// The NOTICE's countdown under the alert, at about half its peak, where the zoom it replaced sat.
const COUNTDOWN_PEAK = 0.11
// The countdown's beats a second apart, as the clip has them.
const BEAT_MS = 1000
// How long a NOTICE shows: to its peak, then its effect to one tick before its end
// (`run-board-sound-score.ts` → `AFTER_PEAK_MS`).
const NOTICE_MS = (PEAK_TICKS + NOTICE_END - 1) * TICK_MS
// The NOTICE's close, the radar clearing, at the previous ENDING's level, under the alert's.
const NOTICE_CLOSE_PEAK = PART_PEAK

// How long `sound` plays.
function sound_ms(sound: Sound): number {
	return (
		(run_board_sound_voice.sound_samples(sound).length * 1000) / run_board_sound_shape.SAMPLE_RATE
	)
}

// How long `measured` plays.
function ms_of(measured: Measured): number {
	return sound_ms(sound_of(measured, 1))
}

const QB5_MS = ms_of(QB5)

// The OPENING, each sound on its picture's step (`run-board-theme-codec-opening.ts` → `MG_OPEN`,
// `MG_DIAL`), at the calling's level as the scene has them, the whine under it: the confirm as CALL first lights, a
// select on each digit group the dial locks and the confirm as it settles, the clip's own spacing; the
// call's ring, its two bursts of two rings as the clean clip has them (pEarkcns2rk), from PTT's first
// flash; the static from the frame's opening through the codec's closing; the whine with the sweep,
// right after the static.
function opening_cues(play: Play, peaks: OpeningPeaks): Array<Cue> {
	const select = play('SELECT', CALL_PEAK)
	const selects = MG_DIAL.selects.map(({ at_ms }) => ({ at_ms, sound: select }))
	const { confirm } = MG_DIAL

	return [
		{ at_ms: 0, sound: play('CONFIRM_ON', peaks.confirm_on) },
		...selects,
		{ at_ms: confirm.at_ms, sound: play('CONFIRM', peaks.confirm) },
		{ at_ms: MG_OPEN.ptt * TICK_MS, sound: play('ENTER', CALL_PEAK) },
		{ at_ms: MG_OPEN.open * TICK_MS, sound: play('HISS', peaks.hiss) },
		{ at_ms: MG_OPEN.sweep * TICK_MS, sound: play('WHINE', peaks.whine) },
	]
}

// The previous ENDING, kept while `JOSH_BOARD_CODEC_ENDING=signoff` plays it: the main menu's
// flutter as the call drops, the codec closing as the codec closes.
function sign_off_cues(render: Render): Array<Cue> {
	return [
		{ at_ms: 0, sound: render.measured(QB3, QB3_PEAK) },
		{ at_ms: MG_END.close * TICK_MS, sound: render.measured(CLOSE, CALL_PEAK) },
	]
}

// The ENDING, the game over (l-IY1zkMbXM, from the whine at 73.70 s): the whine as the flare comes in,
// the call coming in as CALLBACK lights (77.06 s), the shot (78.58 s). Their levels keep the scene's,
// each measured above the music just before it: the whine 4.0 dB and the call 10.8 dB under the shot.
function over_cues(play: Play): Array<Cue> {
	return [
		{ at_ms: 0, sound: play('OVER_WHINE', OVER_WHINE_PEAK) },
		{ at_ms: OVER_CALL_MS, sound: play('ENTER', OVER_CALL_PEAK) },
		{ at_ms: OVER_BANG_MS, sound: play('BANG', OVER_BANG_PEAK) },
	]
}

// The countdown's beats over the NOTICE, a second apart as the clip has them and on the trace bars'
// second (`run-board-theme-host-flash.ts` → `trace_on`: the bars light from one tick before the peak,
// a bar every TRACE_EVERY ticks, each lit for half of that): from the first beat after the alert, one
// as each bar lights and one as it goes out, to the last bar's. Every beat plays whole, its own cut
// short of the next.
function countdown_cues(render: Render, alert: Sound): Array<Cue> {
	const first_bar_ms = (PEAK_TICKS - 1) * TICK_MS
	const last_bar_ms =
		first_bar_ms + (Math.ceil(TRACE_END / TRACE_EVERY) - 1) * TRACE_EVERY * TICK_MS
	const first_ms = first_bar_ms - Math.floor((first_bar_ms - sound_ms(alert)) / BEAT_MS) * BEAT_MS
	const beats = (last_bar_ms - first_ms) / BEAT_MS + 1
	const beat = render.measured(COUNTDOWN, COUNTDOWN_PEAK)

	return Array.from({ length: beats }, (_, index) => ({
		at_ms: first_ms + index * BEAT_MS,
		sound: beat,
	}))
}

// The NOTICE's bed and close: the countdown from the alert's end to the last trace bar, then the radar
// clearing, ending as the NOTICE ends, after the last beat has died away.
function notice_cues(render: Render, alert: Sound): Array<Cue> {
	const close_ms = NOTICE_MS - ms_of(RADAR_CLEAR)
	const close = render.measured(RADAR_CLEAR, NOTICE_CLOSE_PEAK)

	return [...countdown_cues(render, alert), { at_ms: close_ms, sound: close }]
}

// The NOTICE: the alert as ALERT flashes, on the SPU (the render's, `Render`), then the countdown
// beating on; nothing of its own on the blinks or the peak. The close is a cue (`notice_cues`), so it
// ends with the NOTICE rather than being cut by it.
function notice_of(render: Render): Palette['notice'] {
	const call = render.chips(render.alert, NOTICE_PEAK)

	return { call, bed: QUIET, peak: SILENT, close: SILENT, cues: notice_cues(render, call) }
}

// The ROW: the rush rings on from the letters' end, after the typing, rather than ending with it.
function row_of(render: Render): Palette['row'] {
	return {
		start: render.measured(TRILL, ROW_PEAK),
		during: QUIET,
		end: render.measured(QB5, ROW_PEAK),
		ring_ms: QB5_MS,
	}
}

// The OPENING's static, whine and confirms' peaks of a palette.
type OpeningPeaks = Readonly<{ hiss: number; whine: number; confirm_on: number; confirm: number }>

// The codec palette named `name`, its data played by `render`, its static and whine at `peaks`: the
// PROGRESS's end the codec closing with its top (`CLOSE_TOP`); the board appearing on the codec's
// whine, an OPENING cue at the sweep rather than a last sound ending with the OPENING; the previous
// ENDING's last dot going out on putting an item down, the game over ending silent, the previous
// ENDING a WAV of its own.
function codec_palette(name: string, render: Render, peaks: OpeningPeaks): Palette {
	return {
		name,
		notice: notice_of(render),
		row: row_of(render),
		progress_end: render.measured(CLOSE_TOP, PROGRESS_PEAK),
		progress_ring_ms: ms_of(CLOSE_TOP),
		appear: SILENT,
		vanish: is_sign_off() ? render.measured(DROP, PART_PEAK) : SILENT,
		opening_cues: opening_cues(play_of(render), peaks),
		ending_cues: is_sign_off() ? sign_off_cues(render) : over_cues(play_of(render)),
		part_bed: QUIET,
		...(is_sign_off() && { ending_variant: SIGN_OFF }),
	}
}

// The sound demo's sounds (`run-board-theme-sound-demo.ts`) of the parts' cues, each at the level its
// first cue plays it: the OPENING's, the ENDING's, the call's ring named CALL as the user names it.
function part_sounds(play: Play, peaks: OpeningPeaks): Array<readonly [string, () => Sound]> {
	return [
		['HISS', () => play('HISS', peaks.hiss)],
		['BANG', () => play('BANG', OVER_BANG_PEAK)],
		['SELECT', () => play('SELECT', CALL_PEAK)],
		['WHINE', () => play('WHINE', peaks.whine)],
		['OVER_WHINE', () => play('OVER_WHINE', OVER_WHINE_PEAK)],
		['CALL', () => play('ENTER', CALL_PEAK)],
		['CONFIRM_ON', () => play('CONFIRM_ON', peaks.confirm_on)],
		['CONFIRM', () => play('CONFIRM', peaks.confirm)],
	]
}

// The sound demo's sounds of the events' cues and the typing, each at the level it plays at: the
// NOTICE's call named ALERT as the user names it, the typing's tick of sound variant `variant`.
function event_sounds(render: Render, variant: string): Array<readonly [string, () => Sound]> {
	return [
		['RADAR_CLEAR', () => render.measured(RADAR_CLEAR, NOTICE_CLOSE_PEAK)],
		['ALERT', () => render.chips(render.alert, NOTICE_PEAK)],
		['TICK', () => run_board_sound_codec.tick_sound(variant)],
		['COUNTDOWN', () => render.measured(COUNTDOWN, COUNTDOWN_PEAK)],
		['TRILL', () => render.measured(TRILL, ROW_PEAK)],
		['QB5', () => render.measured(QB5, ROW_PEAK)],
		['CLOSE_TOP', () => render.measured(CLOSE_TOP, PROGRESS_PEAK)],
		['QB3', () => render.measured(QB3, QB3_PEAK)],
		['CLOSE', () => render.measured(CLOSE, CALL_PEAK)],
		['DROP', () => render.measured(DROP, PART_PEAK)],
	]
}

// Every sound the codec palette plays alone, in the sound demo's order: the user's list first.
const SOUND_ORDER = [
	'HISS',
	'BANG',
	'RADAR_CLEAR',
	'SELECT',
	'WHINE',
	'OVER_WHINE',
	'CALL',
	'ALERT',
	'CONFIRM_ON',
	'CONFIRM',
	'TICK',
	'COUNTDOWN',
	'TRILL',
	'QB5',
	'CLOSE_TOP',
	'QB3',
	'CLOSE',
	'DROP',
]

// The sounds of sound variant `variant`'s palette, played by `render` at `peaks`.
function sounds_of(
	render: Render,
	peaks: OpeningPeaks,
	variant: string,
): ReadonlyMap<string, () => Sound> {
	const sounds = new Map([...part_sounds(play_of(render), peaks), ...event_sounds(render, variant)])

	return new Map(SOUND_ORDER.map((name) => [name, sounds.get(name) ?? (() => SILENT)]))
}

// The codec palette of sound variant `variant`, with the sound demo's sounds.
function demo_palette(name: string, render: Render, peaks: OpeningPeaks, variant: string): Palette {
	return { ...codec_palette(name, render, peaks), sounds: sounds_of(render, peaks, variant) }
}

const CODEC = demo_palette(
	'codec',
	FIRST_RENDER,
	{
		hiss: CALL_PEAK,
		whine: OPENING_WHINE_PEAK,
		confirm_on: FIRST_CONFIRM_ON_PEAK,
		confirm: FIRST_CONFIRM_PEAK,
	},
	FIRST_VARIANT,
)

// The undecided candidates, its tracks WAVs of their own by its name: SOUND 1 with each fitted cue
// waiting for the user's ear (`run-board-sound-codec-instruments.ts` → `CANDIDATES`).
const CANDIDATE_PEAKS: OpeningPeaks = {
	hiss: HISS_PEAK,
	whine: CANDIDATE_WHINE_PEAK,
	confirm_on: CANDIDATE_CONFIRM_PEAK,
	confirm: CANDIDATE_CONFIRM_PEAK,
}
const CANDIDATE = demo_palette('codec-2', CANDIDATE_RENDER, CANDIDATE_PEAKS, SECOND_VARIANT)

// The experiments (`run-board-sound-codec-instruments.ts` → `CHIP_EXPERIMENTS`): every cue as SOUND 2
// plays it but each experiment's, which plays in place of the cue it tries, for comparing the two by
// ear.
const EXPERIMENT = demo_palette('codec-3', EXPERIMENT_RENDER, CANDIDATE_PEAKS, THIRD_VARIANT)

// The palette of each sound variant other than the first, SOUND 1 being `CODEC`
// (`run-board-sound-codec-variant.ts`): SOUND 2 the candidates, SOUND 3 the experiments against them,
// for comparing with SOUND 2 by ear.
const CODEC_VARIANTS: Readonly<Record<string, Palette>> = {
	[SECOND_VARIANT]: CANDIDATE,
	[THIRD_VARIANT]: EXPERIMENT,
}

const run_board_sound_palettes_codec = { CODEC, CODEC_VARIANTS, SOUND_ORDER }

export { run_board_sound_palettes_codec }
