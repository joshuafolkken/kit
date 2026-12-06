import type { Band } from './run-board-sound-filter'
import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Samples, type Tone } from './run-board-sound-shape'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'

// The skynet theme's sounds synthesised from values measured on the Terminator films, each part's
// source named beside it (video id and second). Study stage: as measured, levels kept in their
// measured order under the board's loudness; a value the measurement lacked is marked "Filled". The
// numbers in the code are the measured values; the comments say what each is and where it was read.
// Each sound sits on the tube's own moments (`run-board-theme-host-tube.ts`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS } = run_board_theme_host_state
const { tone } = run_board_sound_shape
const { band_hiss, beep, rest, sample_at } = run_board_sound_voice
// Filled: no decay was measured on a held burst, so it holds its level to its end.
const HELD_MS = 60_000
// The bursts' band as read on the clips' average spectra: strongest around 4-6 kHz, falling away
// below 3 kHz and above, gone past 15 kHz (where the uploads cut anyway). Filled: first-order edges.
const BURST_BAND: Band = { low_hz: 3000, high_hz: 15_000 }
// The reboot's bursts are combed (D8kezWRetKA, 7.06 s): notches about 735 Hz apart across
// 3-7.5 kHz. Filled: a comb of that spacing sets its notches up to a fifth of a step off the read ones.
const REBOOT_BAND: Band = { ...BURST_BAND, comb_hz: 735 }

// A tone at `level` of its sound's loudest part.
function toned(level: number, spec: Tone): Segment {
	return { samples: () => tone(spec).map((value) => value * level) }
}

// OPENING — T2's reboot, the vision switching on (video D8kezWRetKA from 7.06 s; cross-checked on
// zvRQonLjhFw from 6.0 s). Noise bursts tied to the picture's glitches, a thump under each; a rising
// chirp as the first text shows; then a train of pure beeps as the second text types.
// The bursts in their combed band (`REBOOT_BAND`). The thump's pitch as read under the bursts; its
// length and decay are filled.
function burst(ms: number, decay_ms: number, seed: number): Sound {
	return {
		peak: 0.07,
		layers: [
			[band_hiss(REBOOT_BAND, ms, decay_ms, seed)],
			[toned(0.35, { hz: 275, ms: 150, wave: 'sine', decay_ms: 80 })],
		],
	}
}

// The chirp: one rising sweep, read on both sources (filled: one, where several were reported), at
// about a thirteenth of the beeps' level; its wave is filled as sine.
const CHIRP: Sound = { peak: 0.007, layers: [[beep(1450, 400, 'sine', { to_hz: 1850 })]] }

// The beep train: each beep on for its measured length at its measured period, pure. Pitch
// unconfirmed between two sources (1852-1895 Hz on D8kezWRetKA, 1938-1981 Hz on zvRQonLjhFw), built
// between them. The faint partials near 4 and 6 kHz are not built: their level was not measured. The
// opening holds three of the nine.
const BEEP = beep(1874, 128, 'sine')
const BEEP_GAP = rest(227.5 - 128)
const BEEPS: Sound = { peak: 0.1, layers: [[BEEP, BEEP_GAP, BEEP, BEEP_GAP, BEEP]] }

// The first burst with the sparking dot and the second with the line running out, at their measured
// starts; the third and fourth are left out, as the board's opening is shorter than the film's. The
// chirp as the picture opens on the board's text; the beeps are the board appearing (`appear`),
// ending with the opening.
const OPENING_CUES: ReadonlyArray<Cue> = [
	// The first burst, its decay as read.
	{ at_ms: 0, sound: burst(410, 120, 9001) },
	{ at_ms: 610, sound: burst(460, HELD_MS, 9002) },
	// The tube's line has run out to both edges: the picture opens.
	{ at_ms: 20 * TICK_MS, sound: CHIRP },
]

// ENDING — T2's final shutdown, the vision switching off (glide: video YnIFq2VAUzE from 2.33 s; bursts:
// oeBxKWZLyis from 245.6 s). The glide falls from 1700 to 689 Hz, exponential-like (it fits the
// measured points within a few percent), its level swelling to the middle and easing off as read on
// the clip; a 2× partial early. Confirmed on one source only. Filled: its wave (sine); the faint hiss
// is not built.
type Point = readonly [ms: number, gain: number]

const GLIDE_GAIN: ReadonlyArray<Point> = [
	[0, 0.2],
	[200, 0.4],
	[400, 0.4],
	[560, 1],
	[700, 0.7],
	[900, 0.5],
]

// The samples from `from` to `to` scaled by the level between the two points.
function leveled_between(samples: Samples, from: Point, to: Point): void {
	const start = sample_at(from[0])
	const end = Math.min(samples.length, sample_at(to[0]))

	for (let index = start; index < end; index += 1) {
		const gain = from[1] + ((to[1] - from[1]) * (index - start)) / (end - start)

		samples[index] = (samples[index] ?? 0) * gain
	}
}

function glide(): Samples {
	const samples = tone({ hz: 1700, to_hz: 689, ms: 900, wave: 'sine', curve: 'exponential' })

	for (const [index, from] of GLIDE_GAIN.entries()) {
		leveled_between(samples, from, GLIDE_GAIN[index + 1] ?? from)
	}

	return samples
}

const GLIDE: Sound = {
	peak: 0.1,
	layers: [
		[{ samples: glide }],
		[rest(160), toned(0.4, { hz: 2900, to_hz: 2500, ms: 110, wave: 'sine' })],
	],
}

// The bursts while the picture glitches: the first two as the picture closes; the third and fourth
// are left out, as they fall past the closing. Filled: their level, the opening's bursts' (no common
// source measured them beside the glide); held, in the bursts' band — no comb could be read on the
// shutdown's. The quieter clicks the investigation heard read on the clip as a steady tick near
// 2.36 kHz all through it, before, during and after the bursts: the scene's own, not built. The glide
// on the collapse: from the line, through the dot.
const ENDING_CUES: ReadonlyArray<Cue> = [
	{ at_ms: 0, sound: { peak: 0.07, layers: [[band_hiss(BURST_BAND, 100, HELD_MS, 9003)]] } },
	{ at_ms: 250, sound: { peak: 0.07, layers: [[band_hiss(BURST_BAND, 150, HELD_MS, 9004)]] } },
	// The picture has closed to the tube's line.
	{ at_ms: 16 * TICK_MS, sound: GLIDE },
]

// Typing — T2's bar scene, text scrolling (video XPtVZ69lomk from 68.8 s): a tick of three partials,
// the middle one the strongest. Filled: its wave (sine), its length (the longest read) and decay. The
// board keeps its own pace, a letter a tick.
const LETTER: Sound = {
	peak: 0.12,
	layers: [
		[beep(2348, 23, 'sine', { decay_ms: 12 })],
		[toned(0.6, { hz: 1895, ms: 23, wave: 'sine', decay_ms: 12 })],
		[toned(0.6, { hz: 2584, ms: 23, wave: 'sine', decay_ms: 12 })],
	],
}

// Typed end — T2's bar scene, MATCH finishing (video XPtVZ69lomk, 127.64 s): a short pure tone with
// a lower partial at under half its level. The pitch as read between the bins on the clip (the
// investigation's bin read 1120 Hz); the length as reported. PROGRESS's and a typed line's alike.
const TYPED_END: Sound = {
	peak: 0.09,
	layers: [[beep(1095, 41, 'sine')], [toned(0.45, { hz: 818, ms: 41, wave: 'sine' })]],
}

// ROW — T2's bar scene, the biker analysed (video XPtVZ69lomk, 124-129 s; chirps cross-checked on
// CZlEiD6Nmnc, 119.95-121.1 s). The click: a broadband hit, then a second one after it, as read on
// the clean clip, strongest at 3-5 kHz and reaching past 14 kHz: the bursts' band. Filled: the
// first's length as reported, the second's as one read, both decays, the band's edges.
const CLICK: ReadonlyArray<Segment> = [
	band_hiss(BURST_BAND, 50, 20, 9005),
	rest(90),
	band_hiss(BURST_BAND, 20, 10, 9006),
]
// The steady tone beside the clicks, at its level beside the click's: the start's pitch for its
// measured length from the first click, then, after a short gap, a little higher on past the MATCH.
// Unconfirmed: HUD or the scene's ambience.
const TONE_LEVEL = 0.16
// The chirp train's level beside the click's (filled, see below); the click is set so a click over
// the train and the tone under them stays at ROW's loudness.
const CHIRP_SHARE = 0.5
const ROW_PEAK = 0.11 / (1 + CHIRP_SHARE + TONE_LEVEL)
const START_TONE_MS = 1450
const TONE_GAP_MS = 100
// The ROW screen holds 24 ticks after the lane types (`run-board-theme-skynet.ts` → ROW_TAIL), as
// long as the film's tone rings past the MATCH.
const RING_MS = 24 * TICK_MS
// The clicks repeat a little slower on the film; on the board every eight ticks — every second step of
// the brackets closing.
const CLICK_EVERY_MS = 8 * TICK_MS

const ROW_START: Sound = {
	peak: ROW_PEAK,
	layers: [CLICK, [toned(TONE_LEVEL, { hz: 713, ms: START_TONE_MS, wave: 'sine' })]],
}
const ROW_CLICK: Sound = { peak: ROW_PEAK, layers: [CLICK] }
const ROW_END: Sound = {
	peak: ROW_PEAK,
	layers: [CLICK, [toned(TONE_LEVEL, { hz: 719, ms: RING_MS, wave: 'sine' })]],
}

// The tone on through the typing, after the start's own and its gap.
function row_tone(ms: number): Samples {
	const quiet = Math.min(ms, START_TONE_MS + TONE_GAP_MS)
	const out = run_board_sound_shape.silence(ms)

	out.set(tone({ hz: 719, ms: ms - quiet, wave: 'sine' }), sample_at(quiet))

	return out
}

// The chirp train while the match climbs: sweeps climbing from 1766 to 2519 Hz, buzzy. Filled: how
// many, their length and spacing, each from 0.85 to 1.31 of its step's pitch (so the train spans the
// measured range), at half the click's level; its trigger on screen is unconfirmed, so it starts with
// the row.
const CHIRPS = 13

function chirp_step(index: number): Array<Segment> {
	const hz = 1766 + ((2519 - 1766) * index) / (CHIRPS - 1)

	return [beep(hz * 0.85, 60, 'square', { to_hz: hz * 1.31 }), rest(10)]
}

const CHIRP_TRAIN: Sound = {
	peak: ROW_PEAK * CHIRP_SHARE,
	layers: [Array.from({ length: CHIRPS }, (_, index) => chirp_step(index)).flat()],
}

// A ROW's beats: the chirp train from its start, and the click every eight ticks while it types.
function row_beats(letters: number): Array<Cue> {
	const clicks = Math.ceil((Math.max(1, letters) * TICK_MS) / CLICK_EVERY_MS)
	const beats = Array.from({ length: clicks }, (_, index) => ({
		at_ms: (index + 1) * CLICK_EVERY_MS,
		sound: ROW_CLICK,
	}))

	return [{ at_ms: 0, sound: CHIRP_TRAIN }, ...beats]
}

const run_board_sound_skynet_film = {
	BEEPS,
	ENDING_CUES,
	LETTER,
	OPENING_CUES,
	RING_MS,
	ROW_END,
	ROW_PEAK,
	ROW_START,
	TONE_LEVEL,
	TYPED_END,
	row_beats,
	row_tone,
}

export { run_board_sound_skynet_film }
