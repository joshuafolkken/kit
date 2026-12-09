import { run_board_theme_codec_ending } from '#scripts/run/board/theme/codec/run-board-theme-codec-ending'
import { run_board_theme_codec_opening } from '#scripts/run/board/theme/codec/run-board-theme-codec-opening'
import { run_board_theme_codec_over } from '#scripts/run/board/theme/codec/run-board-theme-codec-over'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_sound_codec_calls } from './run-board-sound-codec-calls'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import { run_board_sound_codec_items } from './run-board-sound-codec-items'
import { run_board_sound_codec_measured, type Measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_menu } from './run-board-sound-codec-menu'
import { run_board_sound_codec_msx } from './run-board-sound-codec-msx'
import { run_board_sound_codec_over } from './run-board-sound-codec-over'
import { run_board_sound_codec_source } from './run-board-sound-codec-source'
import { run_board_sound_codec_source_confirm } from './run-board-sound-codec-source-confirm'
import { run_board_sound_codec_source_opening } from './run-board-sound-codec-source-opening'
import { run_board_sound_codec_source_over } from './run-board-sound-codec-source-over'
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
// A NOTICE reproduces the alert scene, its own sounds only: the alert (DVmL_6XyVhE 1.04 s) as ALERT
// flashes, then the countdown (t1RhdhA-ygM 0.69 s, the user's pick for the bed) a beat a second on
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
const { CONFIRM_ON, SELECT } = run_board_sound_codec_dial
const { BANG } = run_board_sound_codec_over
const { CONFIRM_NEXT } = run_board_sound_codec_source_confirm
const { SECOND_VARIANT } = run_board_sound_codec_variant
// The OPENING's and the game over's sounds as the user heard them (2026-12-09): the dial's confirm as
// the codec comes on, its select, the static and the shot as measured lines, the source model judged
// worse or the sound noise-main; the confirm as it locks, the call's ring and both whines as source
// models (`run-board-sound-codec-source.ts`), each judged as good and the smaller data. The user's
// rule (2026-12-09): the ear decides per sound; a source model judged worse keeps the measured sound,
// one judged the same keeps the smaller data.
const MEASURED_PARTS = { BANG, CONFIRM_ON, HISS, SELECT }
const SOURCE_PARTS = {
	...run_board_sound_codec_source_opening,
	...run_board_sound_codec_source_over,
}
type Part = keyof typeof MEASURED_PARTS | keyof typeof SOURCE_PARTS

function is_measured(name: Part): name is keyof typeof MEASURED_PARTS {
	return Object.hasOwn(MEASURED_PARTS, name)
}

// A part's sound, named, at `peak`: SOUND 1's, the decided mix.
type Play = (name: Part, peak: number) => Sound

function first_play(name: Part, peak: number): Sound {
	if (is_measured(name)) return sound_of(MEASURED_PARTS[name], peak)

	return run_board_sound_codec_source.sound_of(SOURCE_PARTS[name], peak)
}

// SOUND 2's confirms: the one the user picked next (`run-board-sound-codec-source-confirm.ts`) for
// both, each at the call scene's level against its select by the loudest short window (uTocTDcE0PY),
// raised over the call's peak by what the new confirm rendered at that peak stands short of it; the
// rest as SOUND 1 (scratch codec-confirm2 `balance.ts`, 2026-12-09).
const NEXT_PEAKS: Partial<Record<Part, number>> = { CONFIRM_ON: 1.349, CONFIRM: 1.084 }

function next_play(name: Part, peak: number): Sound {
	const gain = NEXT_PEAKS[name]

	if (gain === undefined) return first_play(name, peak)

	return run_board_sound_codec_source.sound_of(CONFIRM_NEXT, peak * gain)
}

const { ALERT, COUNTDOWN, DROP, RADAR_CLEAR } = run_board_sound_codec_items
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
const PART_PEAK = 0.12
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

// How long `measured` plays.
function ms_of(measured: Measured): number {
	return (
		(run_board_sound_voice.sound_samples(sound_of(measured, 1)).length * 1000) /
		run_board_sound_shape.SAMPLE_RATE
	)
}

const CLOSE_MS = ms_of(CLOSE)
const QB5_MS = ms_of(QB5)

// The OPENING, each sound on its picture's step (`run-board-theme-codec-opening.ts` → `MG_OPEN`,
// `MG_DIAL`), at the calling's level as the scene has them, the whine under it: the confirm as CALL first lights, a
// select on each digit group the dial locks and the confirm as it settles, the clip's own spacing; the
// call's ring, its two bursts of two rings as the clean clip has them (pEarkcns2rk), from PTT's first
// flash; the static from the frame's opening through the codec's closing; the whine with the sweep,
// right after the static.
function opening_cues(play: Play): Array<Cue> {
	const select = play('SELECT', CALL_PEAK)
	const selects = MG_DIAL.selects.map(({ at_ms }) => ({ at_ms, sound: select }))
	const { confirm } = MG_DIAL

	return [
		{ at_ms: 0, sound: play('CONFIRM_ON', CALL_PEAK) },
		...selects,
		{ at_ms: confirm.at_ms, sound: play('CONFIRM', CALL_PEAK) },
		{ at_ms: MG_OPEN.ptt * TICK_MS, sound: play('ENTER', CALL_PEAK) },
		{ at_ms: MG_OPEN.open * TICK_MS, sound: play('HISS', CALL_PEAK) },
		{ at_ms: MG_OPEN.sweep * TICK_MS, sound: play('WHINE', OPENING_WHINE_PEAK) },
	]
}

// The previous ENDING, kept while `JOSH_BOARD_CODEC_ENDING=signoff` plays it: the main menu's
// flutter as the call drops, the codec closing as the codec closes.
function sign_off_cues(): Array<Cue> {
	return [
		{ at_ms: 0, sound: sound_of(QB3, PART_PEAK * 0.8) },
		{ at_ms: MG_END.close * TICK_MS, sound: sound_of(CLOSE, CALL_PEAK) },
	]
}

// The ENDING, the game over (l-IY1zkMbXM, from the whine at 73.70 s): the whine as the flare comes in,
// the call coming in as CALLBACK lights (77.06 s), the shot (78.58 s). Their levels keep the scene's,
// each measured above the music just before it: the whine 4.0 dB and the call 10.8 dB under the shot.
function over_cues(): Array<Cue> {
	return [
		{ at_ms: 0, sound: first_play('OVER_WHINE', OVER_WHINE_PEAK) },
		{ at_ms: OVER_CALL_MS, sound: first_play('ENTER', OVER_CALL_PEAK) },
		{ at_ms: OVER_BANG_MS, sound: first_play('BANG', OVER_BANG_PEAK) },
	]
}

// The countdown's beats over the NOTICE, a second apart as the clip has them and on the trace bars'
// second (`run-board-theme-host-flash.ts` → `trace_on`: the bars light from one tick before the peak,
// a bar every TRACE_EVERY ticks, each lit for half of that): from the first beat after the alert, one
// as each bar lights and one as it goes out, to the last bar's. Every beat plays whole, its own cut
// short of the next.
function countdown_cues(): Array<Cue> {
	const first_bar_ms = (PEAK_TICKS - 1) * TICK_MS
	const last_bar_ms =
		first_bar_ms + (Math.ceil(TRACE_END / TRACE_EVERY) - 1) * TRACE_EVERY * TICK_MS
	const first_ms = first_bar_ms - Math.floor((first_bar_ms - ms_of(ALERT)) / BEAT_MS) * BEAT_MS
	const beats = (last_bar_ms - first_ms) / BEAT_MS + 1
	const beat = sound_of(COUNTDOWN, COUNTDOWN_PEAK)

	return Array.from({ length: beats }, (_, index) => ({
		at_ms: first_ms + index * BEAT_MS,
		sound: beat,
	}))
}

// The NOTICE's bed and close: the countdown from the alert's end to the last trace bar, then the radar
// clearing, ending as the NOTICE ends, after the last beat has died away.
function notice_cues(): Array<Cue> {
	const close_ms = NOTICE_MS - ms_of(RADAR_CLEAR)

	return [...countdown_cues(), { at_ms: close_ms, sound: sound_of(RADAR_CLEAR, NOTICE_CLOSE_PEAK) }]
}

const CODEC: Palette = {
	name: 'codec',
	notice: {
		// The alert as ALERT flashes, then the countdown beating on; nothing of its own on the blinks
		// or the peak. The close is a cue (`notice_cues`), so it ends with the NOTICE rather than being
		// cut by it.
		call: sound_of(ALERT, NOTICE_PEAK),
		bed: QUIET,
		peak: SILENT,
		close: SILENT,
		cues: notice_cues(),
	},
	row: {
		start: sound_of(TRILL, ROW_PEAK),
		during: QUIET,
		end: sound_of(QB5, ROW_PEAK),
		// The rush rings on from the letters' end, after the typing, rather than ending with it.
		ring_ms: QB5_MS,
	},
	progress_end: sound_of(CLOSE, PROGRESS_PEAK),
	progress_ring_ms: CLOSE_MS,
	// The board appears on the codec's whine, an OPENING cue at the sweep rather than a last sound
	// ending with the OPENING.
	appear: SILENT,
	// The previous ENDING's last dot going out on putting an item down; the game over ends silent.
	vanish: is_sign_off() ? sound_of(DROP, PART_PEAK) : SILENT,
	opening_cues: opening_cues(first_play),
	ending_cues: is_sign_off() ? sign_off_cues() : over_cues(),
	part_bed: QUIET,
	// The previous ENDING is a WAV of its own, never the game over's.
	...(is_sign_off() && { ending_variant: SIGN_OFF }),
}

// SOUND 2, the trial adjustments, its tracks WAVs of their own by its name: SOUND 1 with the OPENING's
// confirms swapped (`next_play`) and the PROGRESS's typed end the CLOSE with its top (`CLOSE_TOP`).
const CODEC_2: Palette = {
	...CODEC,
	name: 'codec-2',
	opening_cues: opening_cues(next_play),
	progress_end: sound_of(CLOSE_TOP, PROGRESS_PEAK),
	progress_ring_ms: ms_of(CLOSE_TOP),
}

// The palette of each sound variant other than the first, SOUND 1 being `CODEC`
// (`run-board-sound-codec-variant.ts`).
const CODEC_VARIANTS: Readonly<Record<string, Palette>> = { [SECOND_VARIANT]: CODEC_2 }

const run_board_sound_palettes_codec = { CODEC, CODEC_VARIANTS }

export { run_board_sound_palettes_codec }
