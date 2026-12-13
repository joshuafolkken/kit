import { run_board_theme_codec_opening } from '#scripts/run/board/theme/codec/run-board-theme-codec-opening'
import { run_board_theme_codec_prelude } from '#scripts/run/board/theme/codec/run-board-theme-codec-prelude'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_sound_codec } from './run-board-sound-codec'
import { run_board_sound_codec_instruments, type SpuCue } from './run-board-sound-codec-instruments'
import { run_board_sound_codec_order } from './run-board-sound-codec-order'
import { run_board_sound_codec_psg } from './run-board-sound-codec-psg'
import { run_board_sound_codec_spu, type Coding } from './run-board-sound-codec-spu'
import { run_board_sound_codec_spu_reverb } from './run-board-sound-codec-spu-reverb'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import type { Cue, Palette } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice, type Bed, type Sound } from './run-board-sound-voice'

// The codec board's palette: every sound rebuilt from the user's clips (`run-board-sound-codec-*.ts`),
// each laid on the moment its picture draws, the times read from the theme's own time lines.
// The OPENING, on SOUND 2 and SOUND 3 the DROP on black before the card, then the user's call scene
// (uTocTDcE0PY 10.48-15.75 s): the confirm as the codec comes on,
// a select on each step of the dial, the confirm as it locks, the calling rung longer twice as PTT
// flashes, the static as the frame opens and the codec closes to a line, and right after it the
// codec's opening whine as the sweep brings the board up; no typed end.
// A NOTICE reproduces the alert scene, its own sounds only: the prelude's black silent; the alert
// (DVmL_6XyVhE 1.04 s, on the SPU) as the prelude's "!" turns pink (JjPpX1g1juo 76.23 s); on SOUND 2
// its whine (JjPpX1g1juo 76.94 s) right after it, as ALERT flashes; then the countdown (t1RhdhA-ygM 0.69 s, the user's pick for the bed) a beat a second on
// the trace bars' second, then the radar clearing (Metal Gear Solid 2, 8twQWh_XpTs 5.03 s, the user's
// pick for the close) as the NOTICE ends; the peak stays silent. A ROW: the MSX
// Metal Gear's trill and glide (E-9T5MpXftg 14.85 s, the user's pick) as the contact comes in, the
// main menu's rush (its clean take, l-IY1zkMbXM 102.90 s) as it settles. A PROGRESS: the codec closing as its call ends. The ENDING, the game over (l-IY1zkMbXM 73.70 s): its whine (syYug2rV1qQ 1.07 s) as the
// flare comes in, the call coming in as CALLBACK lights, the shot (l-IY1zkMbXM 78.58 s), the cry in among
// them where the game puts its caller's cry (`OVER_CRY_MS`). IDLE stays silent.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its levels */

const { FIRST_VARIANT, SECOND_VARIANT, THIRD_VARIANT } = run_board_sound_codec_variant

// How every sound set stores the SPU's samples: ADPCM, as a PS1's are. The `pcm` coding
// (`run-board-sound-codec-spu.ts` → `Coding`) is kept for a later player's ADPCM noise ON/OFF option;
// no sound set plays it since its slot was dropped (the user, 2026-12-10).
const SPU_CODING: Coding = 'adpcm'

// A PS1 cue by name: its chip notes the user approved by ear (`run-board-sound-codec-instruments.ts` →
// `CHIPS`, every sound set alike) at `peak`, their samples stored under SPU_CODING. The user's rule
// (2026-12-09): SPU first; every PS1 or PS2 cue plays on the SPU; where the SPU version is worse, the
// SPU version is improved.
function spu(name: SpuCue, peak: number): Sound {
	return run_board_sound_codec_spu.notes_sound(
		run_board_sound_codec_instruments.CHIPS[name],
		peak,
		SPU_CODING,
	)
}

const { NOTICE_END, TICK_MS, TRACE_END, TRACE_EVERY } = run_board_theme_host_state
const { MG_DIAL, MG_OPEN } = run_board_theme_codec_opening
// The theme's NOTICE peak, its prelude before the ALERT counted in (`run-board-theme-codec-prelude.ts`).
const { PEAK, STING_FROM, WHINE_FROM } = run_board_theme_codec_prelude

const SILENT: Sound = { peak: 0, layers: [] }
const QUIET: Bed = { peak: 0, from_gain: 1 }
const NOTICE_PEAK = 0.22
const ROW_PEAK = 0.11
const PROGRESS_PEAK = 0.09
const CALL_PEAK = 0.16
// The whine on the SPU at the clean clip's level against the call's ring (pEarkcns2rk, by each one's
// loudest short window).
const WHINE_PEAK = 0.078
// The static on the SPU at the call scene's level against its select (uTocTDcE0PY, by each one's
// loudest short window above the music).
const HISS_PEAK = 0.23
// The confirms, the SPU's chip, both 1.0 dB over the select as the clip has them (uTocTDcE0PY, by each
// one's loudest short window).
const CONFIRM_PEAK = CALL_PEAK * 0.989
const PART_PEAK = 0.12
// The game over's shot is the ENDING's loudest, at the notice's peak.
const OVER_BANG_PEAK = 0.22
const OVER_WHINE_PEAK = 0.14
// SOUND 1's and SOUND 3's game over whine: the dry chip through the SPU's reverb at the Studio Large
// setting, at this depth and with this long a tail after the chip ends: the depth whose tail after the
// whine meets the
// game's where it plays it under a quiet stretch of its music (ZgMQYScXCRY, H-SoN3Xkbt4). The clean rip
// (syYug2rV1qQ) carries no room, so the dry chip alone meets it. Within the whine (scratch source study
// `ow-src/final.ts`, user-agreed criteria 2026-12-12):
// - Early: the game's early side/mid (-17 dB) is not reverb: it rises in the same analysis frame as the
//   mid with no pre-delay, drops out with the mid, peaks at lag 0 and is broadband off the whine's lines.
//   The checks instead: side/mid on the whine's lines in the study's early window at or below -33 dB,
//   and the side starting after the preset's pre-delay. This depth meets both.
// - Late: not a pass criterion; the ear decides. The game's late side/mid (-3.4 dB) tracks the whine
//   frame to frame, which no room does; suspected the video's stereo coding, unproven (the rip is mono).
//   This depth reaches x0.38-0.41 of it, and 0.18 is the most the tail allows (x0.45). Reopen only if
//   this sounds narrower than the game at the whine's end, first checking other cues in the same video
//   for the same late side.
const OVER_REVERB_DEPTH = 0.16
const OVER_REVERB_TAIL_MS = 1000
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
const NOTICE_MS = (PEAK + NOTICE_END - 1) * TICK_MS
// SOUND 2's alert whine 8.5 dB under the alert as the clip has it (NnLBZFgFhZY), by each one's loudest
// short window, its floor counted in.
const ALERT_WHINE_PEAK = 0.079
// The blackout at half the alert's peak, in the sound demo alone (the clip's own tail sits 27 dB under
// its alert, too low to hear on a quiet board): the NOTICE's black holds the blackout's tone alone.
const BLACKOUT_PEAK = 0.11
// SOUND 2's blackout tone (the user, 2026-12-13: its "pō" as the black comes in, the one sound under the
// name) 1.4 dB over the alert by each one's loudest short window, as its clip (EJoH7x13YZE) stands over
// the mean of the alert's two gameplay uploads (JjPpX1g1juo 4.6 dB under the tone, NnLBZFgFhZY 1.8 dB
// over it); the alert's loudest window sits 10.8 dB under its peak, the tone's 3 dB.
const PO_PEAK = 0.11
// The cry, every sound set's, 5 dB over the shot by each one's loudest short window, as the clip has it (4 to 6 dB
// over the shot, 7.5 dB over the whine).
const JOSH_PEAK = 0.27
// The NOTICE's close, the radar clearing, at the parts' level, under the alert's.
const NOTICE_CLOSE_PEAK = PART_PEAK
// The main menu's flutter under the parts' level and putting an item down at it, as the sign-off ending
// played them before its removal (2026-12-10); the sound demo plays them, the OPENING the DROP.
const QB3_PEAK = PART_PEAK * 0.8
const DROP_PEAK = PART_PEAK

// How long `sound` plays.
function sound_ms(sound: Sound): number {
	return (
		(run_board_sound_voice.sound_samples(sound).length * 1000) / run_board_sound_shape.SAMPLE_RATE
	)
}

// How long the clips' measured QB5, CLOSE_TOP and RADAR_CLEAR played, the screen times they set: the
// ROW's rush rings on as long, the PROGRESS rings on as long, the NOTICE's close starts as long before
// its end.
const QB5_MS = 2100
const CLOSE_TOP_MS = 790
const RADAR_CLEAR_MS = 1040

// The OPENING, each sound on its picture's step (`run-board-theme-codec-opening.ts` → `MG_OPEN`,
// `MG_DIAL`), at the calling's level as the scene has them, the whine under it: the confirm as CALL first lights, a
// select on each digit group the dial locks and the confirm as it settles, the clip's own spacing; the
// call's ring, its two bursts of two rings as the clean clip has them (pEarkcns2rk), from PTT's first
// flash; the static from the frame's opening through the codec's closing; the whine with the sweep,
// right after the static. Each counts from the card, the scene's start.
function scene_cues(): Array<Cue> {
	const select = spu('SELECT', CALL_PEAK)
	const selects = MG_DIAL.selects.map(({ at_ms }) => ({ at_ms, sound: select }))
	const { confirm } = MG_DIAL

	return [
		{ at_ms: MG_OPEN.call * TICK_MS, sound: spu('CONFIRM_ON', CONFIRM_PEAK) },
		...selects,
		{ at_ms: confirm.at_ms, sound: spu('CONFIRM', CONFIRM_PEAK) },
		{ at_ms: MG_OPEN.ptt * TICK_MS, sound: spu('CALL', CALL_PEAK) },
		{ at_ms: MG_OPEN.open * TICK_MS, sound: spu('HISS', HISS_PEAK) },
		{ at_ms: MG_OPEN.sweep * TICK_MS, sound: spu('WHINE', WHINE_PEAK) },
	]
}

// The OPENING of sound variant `variant`: on SOUND 2 and SOUND 3 the DROP as it starts, on black (the
// user, 2026-12-13); after the theme's lead (`run-board-theme-codec-opening.ts` → `MG_OPEN.lead`), the
// scene's cues. SOUND 1 waits the lead in silence, its cues as they were.
function opening_cues(variant: string): Array<Cue> {
	const lead_ms = MG_OPEN.lead * TICK_MS
	const scene = scene_cues().map((cue) => ({ ...cue, at_ms: lead_ms + cue.at_ms }))

	return variant === FIRST_VARIANT ? scene : [{ at_ms: 0, sound: spu('DROP', DROP_PEAK) }, ...scene]
}

// `dry` through the SPU's reverb in the game over's room (`run-board-sound-codec-spu-reverb.ts`), in
// one layer at `peak`.
function in_room(dry: Sound, peak: number): Sound {
	const { STUDIO_LARGE, with_reverb } = run_board_sound_codec_spu_reverb

	return {
		peak,
		layers: [
			[
				{
					samples: () =>
						with_reverb(
							run_board_sound_voice.sound_samples(dry),
							STUDIO_LARGE,
							OVER_REVERB_DEPTH,
							OVER_REVERB_TAIL_MS,
						),
				},
			],
		],
	}
}

// The game over's whine of sound variant `variant` (the user's slot plan, 2026-12-12): SOUND 2 the dry
// whine, the approved chip with its lines' beat brought down to its clean rip's and its fall on two
// voices a little apart, as the rip's loop repeats (OVER_WHINE_DRY); SOUND 3, and SOUND 1 too (set into
// it on the user's order, 2026-12-12), that dry whine through the SPU's reverb
// (`run-board-sound-codec-spu-reverb.ts`), in one layer at the whine's peak, the reverb giving the room
// the game plays it in, during the whine and after it.
function over_whine(variant: string): Sound {
	const dry = spu('OVER_WHINE_DRY', OVER_WHINE_PEAK)

	if (variant === SECOND_VARIANT) return dry

	return in_room(dry, OVER_WHINE_PEAK)
}

// The game over's cry of each sound variant, one voice per set (the user, 2026-12-13): SOUND 1 "Josh!"
// (`run-board-sound-codec-cue-josh.ts`), SOUND 2 its short urgent call
// (`run-board-sound-codec-cue-josh-panic.ts`), SOUND 3 its long held call
// (`run-board-sound-codec-cue-josh-scream.ts`), both SOUND 1's voice on the game over's own cries.
const CRIES: Readonly<Record<string, SpuCue>> = {
	[FIRST_VARIANT]: 'JOSH',
	[SECOND_VARIANT]: 'JOSH_PANIC',
	[THIRD_VARIANT]: 'JOSH_SCREAM',
}

// The cry of sound variant `variant` on the SPU, in the game over's room as the whine's, the clip's
// ringing tail after the voice.
function josh_cry(variant: string): Sound {
	return in_room(spu(CRIES[variant] ?? 'JOSH', JOSH_PEAK), JOSH_PEAK)
}

// Each sound variant's cry, from the whine, where its pattern in the game over puts the caller's cry:
// SOUND 1 the single late call (bagPyvhg21c 25.47 s, its whine at 18.5 s), in the fade; SOUND 2 the short
// urgent call between the call and the shot, SOUND 3 the long call after the shot (AdAHlyDIV2Y 2.47 s
// and 3.35 s, its whine before the clip, set by its underline's sweep).
const OVER_CRY_MS: Readonly<Record<string, number>> = {
	[FIRST_VARIANT]: 6970,
	[SECOND_VARIANT]: 4270,
	[THIRD_VARIANT]: 5150,
}

// The ENDING, the game over (l-IY1zkMbXM): the whine (of `variant`) as the flare comes in (73.70 s), the
// call coming in as CALLBACK lights (77.06 s), the shot (78.58 s), and the cry of `variant` in among
// them (`OVER_CRY_MS`). Their levels keep the scene's, each measured above the music just before it: the
// whine 4.0 dB and the call 10.8 dB under the shot.
function over_cues(variant: string): Array<Cue> {
	return [
		{ at_ms: 0, sound: over_whine(variant) },
		{ at_ms: OVER_CALL_MS, sound: spu('CALL', OVER_CALL_PEAK) },
		{ at_ms: OVER_BANG_MS, sound: spu('BANG', OVER_BANG_PEAK) },
		{ at_ms: OVER_CRY_MS[variant] ?? OVER_CRY_MS[FIRST_VARIANT] ?? 0, sound: josh_cry(variant) },
	]
}

// The countdown's beats over the NOTICE, a second apart as the clip has them and on the trace bars'
// second (`run-board-theme-host-flash.ts` → `trace_on`: the bars light from one tick before the peak,
// a bar every TRACE_EVERY ticks, each lit for half of that): from the first beat after the alert's
// sounds end (`after_ms`), one as each bar lights and one as it goes out, to the last bar's. Every
// beat plays whole, its own cut short of the next.
function countdown_cues(after_ms: number): Array<Cue> {
	const first_bar_ms = (PEAK - 1) * TICK_MS
	const last_bar_ms =
		first_bar_ms + (Math.ceil(TRACE_END / TRACE_EVERY) - 1) * TRACE_EVERY * TICK_MS
	const first_ms = first_bar_ms - Math.floor((first_bar_ms - after_ms) / BEAT_MS) * BEAT_MS
	const beats = (last_bar_ms - first_ms) / BEAT_MS + 1
	const beat = spu('COUNTDOWN', COUNTDOWN_PEAK)

	return Array.from({ length: beats }, (_, index) => ({
		at_ms: first_ms + index * BEAT_MS,
		sound: beat,
	}))
}

// The alert's sting as the small name goes and the big pink "!" shows, and on SOUND 2 (`variant`) the
// blackout's tone as the black comes in and the alert's whine right after the sting, as the ALERT
// starts, on the theme's moments (`run-board-theme-codec-prelude.ts` → `STING_FROM`, `WHINE_FROM`).
function alert_cues(variant: string): Array<Cue> {
	const alert = { at_ms: STING_FROM * TICK_MS, sound: spu('ALERT', NOTICE_PEAK) }

	if (variant !== SECOND_VARIANT) return [alert]

	return [
		{ at_ms: 0, sound: spu('PO', PO_PEAK) },
		alert,
		{ at_ms: WHINE_FROM * TICK_MS, sound: spu('ALERT_WHINE', ALERT_WHINE_PEAK) },
	]
}

// The NOTICE's cues: the alert's (`alert_cues`), the countdown from their end to the last trace bar,
// then the radar clearing, ending as the NOTICE ends, after the last beat has died away.
function notice_cues(variant: string): Array<Cue> {
	const alerts = alert_cues(variant)
	const after_ms = Math.max(...alerts.map(({ at_ms, sound }) => at_ms + sound_ms(sound)))
	const close = spu('RADAR_CLEAR', NOTICE_CLOSE_PEAK)

	return [
		...alerts,
		...countdown_cues(after_ms),
		{ at_ms: NOTICE_MS - RADAR_CLEAR_MS, sound: close },
	]
}

// The NOTICE of sound variant `variant`, on the theme's peak: the prelude's blackout silent, the alert
// as the "!" turns pink, on the SPU, then the countdown beating on; nothing of its own on the blinks or
// the peak. The close is a cue (`notice_cues`), so it ends with the NOTICE rather than being cut by it.
function notice_of(variant: string): Palette['notice'] {
	return {
		peak_ticks: PEAK,
		call: SILENT,
		bed: QUIET,
		peak: SILENT,
		close: SILENT,
		cues: notice_cues(variant),
	}
}

// The MSX's TRILL at the ROW's level, on the PSG (`run-board-sound-codec-psg.ts` → `TRILL_CHIP`).
function trill(): Sound {
	return run_board_sound_codec_psg.sound_of(run_board_sound_codec_psg.TRILL_CHIP, ROW_PEAK)
}

// The ROW: the rush rings on from the letters' end, after the typing, rather than ending with it.
function row_of(): Palette['row'] {
	return {
		start: trill(),
		during: QUIET,
		end: spu('QB5', ROW_PEAK),
		ring_ms: QB5_MS,
	}
}

// The codec palette named `name`: the PROGRESS's end the codec closing with its top (`CLOSE_TOP`); the
// board appearing on the codec's whine, an OPENING cue at the sweep rather than a last sound ending
// with the OPENING; the ENDING silent after its cues, its whine of sound variant `variant`.
function codec_palette(name: string, variant: string): Palette {
	return {
		name,
		notice: notice_of(variant),
		row: row_of(),
		progress_end: spu('CLOSE_TOP', PROGRESS_PEAK),
		progress_ring_ms: CLOSE_TOP_MS,
		appear: SILENT,
		vanish: SILENT,
		opening_cues: opening_cues(variant),
		ending_cues: over_cues(variant),
		part_bed: QUIET,
	}
}

// The sound demo's sounds (`run-board-theme-sound-demo.ts`) of the parts' cues, each at the level its
// first cue plays it: the OPENING's, the ENDING's (its whine of sound variant `variant`), the call's
// ring named CALL as the user names it.
function part_sounds(variant: string): Array<readonly [string, () => Sound]> {
	return [
		['HISS', () => spu('HISS', HISS_PEAK)],
		['BANG', () => spu('BANG', OVER_BANG_PEAK)],
		['SELECT', () => spu('SELECT', CALL_PEAK)],
		['WHINE', () => spu('WHINE', WHINE_PEAK)],
		['OVER_WHINE', () => over_whine(variant)],
		['CALL', () => spu('CALL', CALL_PEAK)],
		['CONFIRM_ON', () => spu('CONFIRM_ON', CONFIRM_PEAK)],
		['CONFIRM', () => spu('CONFIRM', CONFIRM_PEAK)],
	]
}

// The sound demo's sounds of the events' cues and the typing, each at the level it plays at: the
// NOTICE's alert named ALERT as the user names it, the typing's tick and the game over's cry of sound
// variant `variant`; the NOTICE's blackout and the alert's whine on SOUND 2 alone; the main menu's
// flutter, no event's, and putting an item down, the OPENING's first (the user, 2026-12-13).
function event_sounds(variant: string): Array<readonly [string, () => Sound]> {
	const is_second = variant === SECOND_VARIANT

	return [
		['BLACKOUT', () => (is_second ? spu('BLACKOUT', BLACKOUT_PEAK) : SILENT)],
		['ALERT_WHINE', () => (is_second ? spu('ALERT_WHINE', ALERT_WHINE_PEAK) : SILENT)],
		['JOSH', () => josh_cry(variant)],
		['PO', () => (is_second ? spu('PO', PO_PEAK) : SILENT)],
		['RADAR_CLEAR', () => spu('RADAR_CLEAR', NOTICE_CLOSE_PEAK)],
		['ALERT', () => spu('ALERT', NOTICE_PEAK)],
		['TICK', () => run_board_sound_codec.tick_sound(variant)],
		['COUNTDOWN', () => spu('COUNTDOWN', COUNTDOWN_PEAK)],
		['TRILL', () => trill()],
		['QB5', () => spu('QB5', ROW_PEAK)],
		['CLOSE_TOP', () => spu('CLOSE_TOP', PROGRESS_PEAK)],
		['QB3', () => spu('QB3', QB3_PEAK)],
		['DROP', () => spu('DROP', DROP_PEAK)],
	]
}

const { SOUND_ORDER } = run_board_sound_codec_order

// The sounds of sound variant `variant`'s palette.
function sounds_of(variant: string): ReadonlyMap<string, () => Sound> {
	const sounds = new Map([...part_sounds(variant), ...event_sounds(variant)])

	return new Map(SOUND_ORDER.map((name) => [name, sounds.get(name) ?? (() => SILENT)]))
}

// The codec palette of sound variant `variant`, with the sound demo's sounds.
function demo_palette(name: string, variant: string): Palette {
	return { ...codec_palette(name, variant), sounds: sounds_of(variant) }
}

const CODEC = demo_palette('codec', FIRST_VARIANT)

// The candidates, its tracks WAVs of their own by its name: every cue as SOUND 1 plays it, the game
// over's whine its dry chip (OVER_WHINE_DRY).
const CANDIDATE = demo_palette('codec-2', SECOND_VARIANT)

// The experiments, its own tick; every other cue as SOUND 1 plays it.
const EXPERIMENT = demo_palette('codec-3', THIRD_VARIANT)

// The palette of each sound variant other than the first, SOUND 1 being `CODEC`
// (`run-board-sound-codec-variant.ts`): SOUND 2 the candidates, SOUND 3 the experiments, each compared
// with SOUND 1 by ear.
const CODEC_VARIANTS: Readonly<Record<string, Palette>> = {
	[SECOND_VARIANT]: CANDIDATE,
	[THIRD_VARIANT]: EXPERIMENT,
}

const run_board_sound_palettes_codec = { CODEC, CODEC_VARIANTS, SOUND_ORDER }

export { run_board_sound_palettes_codec }
