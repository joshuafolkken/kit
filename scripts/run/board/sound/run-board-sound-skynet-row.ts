import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_sound_filter, type Band } from './run-board-sound-filter'
import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// ROW — T2's bar scene, the biker analysed (video XPtVZ69lomk, 124.30-128.85 s, measured full-band;
// the same on CZlEiD6Nmnc from 96.42 s). What the scene plays: a ~715 Hz tone from the first blip
// to the vision's cut, a little lower at first, then after a short gap on a little higher; a blip on
// screen every ~0.42 s, seven of them; the MATCH tone as the match is typed (`TYPED_END`), the tone
// ringing on after it to the cut. Each blip, averaged over the seven: a ~4.98 kHz tone with a
// partial at two thirds of it, then falling to ~4.1 kHz and held, then a broadband hit. Levels in
// the order read: the tone the strongest under the MATCH, each blip's partials under the tone.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS } = run_board_theme_host_state
const { TYPED_END } = run_board_sound_skynet_film
const { family } = run_board_sound_trace
const { at_level, rest, sample_at } = run_board_sound_voice
const { noise, tone } = run_board_sound_shape
const { banded } = run_board_sound_filter
const GRIT_SEED = 9006

// The blip, read frame by frame over the seven (each nearly the same): the first tone (`BLIP_PITCH`)
// with partials at 2/3 and 2× of it, a second tone (`SECOND`) coming in under it, the first then
// falling fast onto the second's pitch and held; and a gritty noise all through it (`BLIP_NOISE`) —
// a two-part burst at the onset, the sharpest burst under the second tone's entry, a broad one at the
// end, a hiss between — about as loud as the tones at its bursts.
const BLIP_PITCH: ReadonlyArray<Knot> = [
	[0, 4975],
	[65, 4975],
	[88, 4160],
	[105, 4100],
	[125, 4190],
	[140, 4200],
]
const BLIP: ReadonlyArray<Partial> = [
	{
		ratio: 1,
		levels: [
			[0, 0],
			[2, 0.67],
			[65, 0.62],
			[75, 0.67],
			[135, 0.6],
			[145, 0],
		],
	},
	{
		ratio: 2 / 3,
		levels: [
			[0, 0],
			[2, 0.35],
			[62, 0.32],
			[68, 0],
		],
	},
	{
		ratio: 2,
		levels: [
			[0, 0],
			[15, 0],
			[20, 0.2],
			[62, 0.2],
			[68, 0],
		],
	},
]
// The second tone, coming in under the first until the first falls onto it.
const SECOND_PITCH: ReadonlyArray<Knot> = [[0, 4190]]
const SECOND: ReadonlyArray<Partial> = [
	{
		ratio: 1,
		levels: [
			[0, 0],
			[40, 0],
			[46, 0.3],
			[70, 0.3],
			[88, 0],
		],
	},
]
// The noise's bands as read: the bursts flat over the band below, falling off either side; the hiss
// between them highest in its narrower band; the last burst reaching lower. Each band is passed twice,
// for the film's steeper sides.
const BURST: Band = { low_hz: 4000, high_hz: 10_000 }
const HISS: Band = { low_hz: 4000, high_hz: 6500 }
const LAST_BURST: Band = { low_hz: 2000, high_hz: 6000 }
const NOISE_ONSET = 11.2
const NOISE_SHARP = 21.3
const NOISE_LAST = 9.5
const NOISE_HISS = 4.7

// A noise `level` of the blip, `ms` long and dying by `decay_ms`, held twice to `band`.
function grit(level: number, band: Band, ms: number, decay_ms: number): Segment {
	const seed = GRIT_SEED + ms

	return {
		samples: () =>
			banded(banded(noise(ms, decay_ms, seed), band), band).map((value) => value * level),
	}
}

const BLIP_NOISE: Sound['layers'] = [
	[grit(NOISE_ONSET, BURST, 6, 3)],
	[rest(9), grit(NOISE_ONSET * 0.8, BURST, 9, 4)],
	[rest(35), grit(NOISE_SHARP, BURST, 8, 2.5)],
	[rest(130), grit(NOISE_LAST, LAST_BURST, 16, 20)],
	[grit(NOISE_HISS, HISS, 128, 250)],
]
// The blip's loudest sample, its tones and noise together (the noise's sharpest burst), against its
// first tone's held level.
const BLIP_TOP = 2.885
const BLIP_LAYERS: Sound['layers'] = [
	[{ samples: () => family(BLIP_PITCH, BLIP) }],
	[{ samples: () => family(SECOND_PITCH, SECOND) }],
	...BLIP_NOISE,
]
// The levels in the ROW, in the film's order — the MATCH the loudest, the tone under it — with the
// blip's loudest sample (a noise burst) at the ROW's loudness, as loud as the MATCH's, and the tone
// set from the blip as the film has them: the blip's first tone (its partials' scale, `BLIP`) a little
// under the tone (`TONE_OVER_BLIP`). Read by band RMS (the MATCH's body at its loudest frame against
// the tone's mean), the MATCH then sounds about 1.2 times the tone (1.7 before the MATCH's high part
// was built to the film; the film's is about 3.4): the tone stands as the user heard and kept it.
const ROW_LOUD = 0.11
const TONE_OVER_BLIP = 0.8
const TONE_PEAK = (ROW_LOUD / BLIP_TOP) * TONE_OVER_BLIP
// The ringing tone in the end sound, of the MATCH's main partial: on at the tone's level while the row
// typed, as the film's tone runs on unchanged past the MATCH; set beside the end sound's loudest
// sample (its high part's noise), so it rings as loud as before that part was rebuilt.
const RING_LEVEL = 1.07
const BLIP_SOUND: Sound = { peak: ROW_LOUD, layers: BLIP_LAYERS }
// The tone: lower from the first blip, a short gap, then a little higher on to the cut.
const START_TONE_MS = 1550
const TONE_GAP_MS = 100
// The ROW screen holds 24 ticks after the lane types (`run-board-theme-skynet.ts` → ROW_TAIL), as
// the film's tone rings past the MATCH to the vision's cut.
const RING_MS = 24 * TICK_MS
// Each blip's start, from the first: the film's, a little uneven, the last coming early.
const BLIP_AT_MS: ReadonlyArray<number> = [419, 832, 1257, 1664, 2084, 2457]
// The vision's tone's peak in this scene (its two lines together, `run-board-sound-skynet-hud.ts`):
// far under the scan's tone, against its level beside the typing.
const ROW_VISION = TONE_PEAK * 0.056 * 1.4

function row_tone(ms: number): Samples {
	const first = Math.min(ms, START_TONE_MS)
	const quiet = Math.min(ms, START_TONE_MS + TONE_GAP_MS)
	const out = run_board_sound_shape.silence(ms)

	out.set(tone({ hz: 713, ms: first, wave: 'sine' }), 0)
	out.set(tone({ hz: 719, ms: ms - quiet, wave: 'sine' }), sample_at(quiet))

	return out
}

// The ROW's end: the MATCH, the tone ringing on under it.
const ROW_END: Sound = {
	peak: ROW_LOUD,
	layers: [
		...TYPED_END.layers,
		[at_level(RING_LEVEL, { tone: { hz: 719, ms: RING_MS, wave: 'sine' } })],
	],
}

// The blips after the first, at the film's times and count, while the row types.
function row_beats(): Array<Cue> {
	return BLIP_AT_MS.map((at_ms) => ({ at_ms, sound: BLIP_SOUND }))
}

const ROW_DURING = { peak: TONE_PEAK, from_gain: 1, own: row_tone }
const ROW_START: Sound = BLIP_SOUND

const run_board_sound_skynet_row = {
	RING_MS,
	ROW_DURING,
	ROW_END,
	ROW_START,
	ROW_VISION,
	row_beats,
}

export { run_board_sound_skynet_row }
