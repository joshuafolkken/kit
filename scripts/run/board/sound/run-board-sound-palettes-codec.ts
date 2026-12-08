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
import type { Cue, Palette } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice, type Bed, type Sound } from './run-board-sound-voice'

// The codec board's palette: every sound rebuilt from the user's clips (`run-board-sound-codec-*.ts`),
// each laid on the moment its picture draws, the times read from the theme's own time lines.
// The OPENING, the user's call scene (uTocTDcE0PY 10.48-15.75 s): the confirm as the codec comes on,
// a select on each step of the dial, the confirm as it locks, the calling rung longer twice as PTT
// flashes, the static as the frame opens, the codec closing as the codec closes to a line (the typed
// end, uTocTDcE0PY 42.36 s) and the codec's opening whine as the sweep brings the board up.
// A NOTICE reproduces the alert scene, its own sounds only: the alert (DVmL_6XyVhE 1.04 s) as ALERT
// flashes, then the binoculars' zoom (YIgtp8i2y30 2.46 s, the user's pick for the bed) held, and
// pressed again as each trace bar lights; the peak stays silent, the close provisional. A ROW: the MSX
// Metal Gear's trill and glide (E-9T5MpXftg 14.85 s, the user's pick) as the contact comes in, the
// main menu's rush (qbWCYrofB64 10.72 s) as it settles. A PROGRESS: the codec closing as its call ends. The ENDING, the game over (l-IY1zkMbXM 73.70 s): its whine (syYug2rV1qQ 1.07 s) as the
// flare comes in, the call coming in as CONTINUE lights, the shot (l-IY1zkMbXM 78.58 s); the previous
// ending (`JOSH_BOARD_CODEC_ENDING=signoff`) keeps the main menu's flutter (qbWCYrofB64 6.81 s), the
// codec closing and putting an item down (GtivnpsI3R8 1.26 s). IDLE stays silent.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its levels */

const { held_for, repeated, sound_of } = run_board_sound_codec_measured
const { CALLING, CLOSE, ENTER, HISS, WHINE } = run_board_sound_codec_calls
const { CONFIRM, CONFIRM_ON, SELECT } = run_board_sound_codec_dial
const { ALERT, DROP, ZOOM, ZOOM_RELEASE_MS } = run_board_sound_codec_items
const { QB3, QB5 } = run_board_sound_codec_menu
const { TRILL } = run_board_sound_codec_msx
const { NOTICE_END, PEAK_TICKS, TICK_MS, TRACE_END, TRACE_EVERY } = run_board_theme_host_state
const { MG_DIAL, MG_OPEN } = run_board_theme_codec_opening
const { MG_END } = run_board_theme_codec_ending
const { is_sign_off } = run_board_theme_codec_over
const { BANG, OVER_WHINE } = run_board_sound_codec_over

const SILENT: Sound = { peak: 0, layers: [] }
const QUIET: Bed = { peak: 0, from_gain: 1 }
const NOTICE_PEAK = 0.22
const ROW_PEAK = 0.11
const PROGRESS_PEAK = 0.09
const CALL_PEAK = 0.16
const PART_PEAK = 0.12
// The game over's shot is the ENDING's loudest, at the notice's peak.
const OVER_BANG_PEAK = 0.22
const OVER_WHINE_PEAK = 0.14
const OVER_CALL_PEAK = 0.064
// The call's and the shot's starts after the whine (77.06 and 78.58 s against 73.70 s).
const OVER_CALL_MS = 3360
const OVER_BANG_MS = 4880
// The NOTICE's zoom under the alert, at about half its peak.
const ZOOM_PEAK = 0.11
// How long a NOTICE shows: to its peak, then its effect to one tick before its end
// (`run-board-sound-score.ts` → `AFTER_PEAK_MS`).
const NOTICE_MS = (PEAK_TICKS + NOTICE_END - 1) * TICK_MS
// The NOTICE's close, provisional until the user accepts it: the previous ENDING's last sound, putting
// an item down (GtivnpsI3R8 1.26 s), standing in for the radar clearing that no clip has yet; at the
// previous ENDING's level, under the alert's.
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

// The calling rung longer, as the user asked: its second burst played twice (uTocTDcE0PY
// 12.82-13.26 s, a burst's cycle on the clip), its parts cut at their silences, never stretched.
const RINGING = repeated(CALLING, 445, 880)

// The OPENING, each sound on its picture's step (`run-board-theme-codec-opening.ts` → `MG_OPEN`,
// `MG_DIAL`), all at the calling's level as the scene has them: the confirm as CALL first lights, a
// select on each digit group the dial locks and the confirm as it settles, the clip's own spacing; the
// calling rung longer twice, PTT flashing on each; the static from the frame's opening to its end; the
// codec closing is the typed end (`run-board-theme-defs.ts`), at the close; the whine with the sweep.
function opening_cues(): Array<Cue> {
	const ringing = sound_of(RINGING, CALL_PEAK)
	const selects = MG_DIAL.selects.map(({ at_ms }) => ({
		at_ms,
		sound: sound_of(SELECT, CALL_PEAK),
	}))

	return [
		{ at_ms: 0, sound: sound_of(CONFIRM_ON, CALL_PEAK) },
		...selects,
		{ at_ms: MG_DIAL.confirm.at_ms, sound: sound_of(CONFIRM, CALL_PEAK) },
		{ at_ms: MG_OPEN.ptt * TICK_MS, sound: ringing },
		{ at_ms: MG_OPEN.ring * TICK_MS, sound: ringing },
		{ at_ms: MG_OPEN.open * TICK_MS, sound: sound_of(HISS, CALL_PEAK) },
		{ at_ms: MG_OPEN.sweep * TICK_MS, sound: sound_of(WHINE, CALL_PEAK) },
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
// the call coming in as CONTINUE lights (77.06 s), the shot (78.58 s). Their levels keep the scene's,
// each measured above the music just before it: the whine 4.0 dB and the call 10.8 dB under the shot.
function over_cues(): Array<Cue> {
	return [
		{ at_ms: 0, sound: sound_of(OVER_WHINE, OVER_WHINE_PEAK) },
		{ at_ms: OVER_CALL_MS, sound: sound_of(ENTER, OVER_CALL_PEAK) },
		{ at_ms: OVER_BANG_MS, sound: sound_of(BANG, OVER_BANG_PEAK) },
	]
}

// A press on each trace bar over the NOTICE's text, as the bar lights (`run-board-theme-host-flash.ts`
// → `trace_on`): the bars light from one tick before the peak, a bar every TRACE_EVERY ticks.
function bar_presses(close_ms: number): Array<Cue> {
	const first_ms = (PEAK_TICKS - 1) * TICK_MS
	const bars = Math.ceil(TRACE_END / TRACE_EVERY)
	const starts = Array.from({ length: bars }, (_, bar) => first_ms + bar * TRACE_EVERY * TICK_MS)
	// Each held as long as the last bar's can be before the close, so every press ends on its bar.
	const held = held_for(ZOOM, close_ms - (starts.at(-1) ?? 0), ZOOM_RELEASE_MS)

	return starts.map((at_ms) => ({ at_ms, sound: sound_of(held, ZOOM_PEAK) }))
}

// The NOTICE's bed and close: the zoom held through as the alert ends, while ALERT flashes; then
// pressed as each trace bar lights, let go with its own release before the bar goes out; then the
// close, ending as the NOTICE ends (it starts just before the trace ends), after the last press.
function zoom_cues(): Array<Cue> {
	const close_ms = NOTICE_MS - ms_of(DROP)
	const first = { at_ms: ms_of(ALERT), sound: sound_of(ZOOM, ZOOM_PEAK) }

	return [
		first,
		...bar_presses(close_ms),
		{ at_ms: close_ms, sound: sound_of(DROP, NOTICE_CLOSE_PEAK) },
	]
}

const CODEC: Palette = {
	name: 'codec',
	notice: {
		// The alert as ALERT flashes, then the zoom pressed again and again; the alert scene has no
		// sound of its own on the blinks or the peak. The close is a cue (`zoom_cues`), so it ends with
		// the NOTICE rather than being cut by it.
		call: sound_of(ALERT, NOTICE_PEAK),
		bed: QUIET,
		peak: SILENT,
		close: SILENT,
		cues: zoom_cues(),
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
	opening_cues: opening_cues(),
	ending_cues: is_sign_off() ? sign_off_cues() : over_cues(),
	part_bed: QUIET,
}

// When the OPENING's codec closes to a line: its typed end, the codec closing, sounds from there.
const CLOSE_AT_MS = MG_OPEN.close * TICK_MS

const run_board_sound_palettes_codec = { CLOSE_AT_MS, CODEC }

export { run_board_sound_palettes_codec }
