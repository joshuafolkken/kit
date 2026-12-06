import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'

// ROW — T2's bar scene, the biker analysed (video XPtVZ69lomk, 124.30-128.85 s, measured full-band;
// the same on CZlEiD6Nmnc from 96.42 s). What the scene plays: a ~715 Hz tone from the first blip
// to the vision's cut, a little lower at first, then after a short gap on a little higher; a blip on
// screen every ~0.42 s, seven of them; the MATCH tone as the match is typed (`TYPED_END`), the tone
// ringing on after it to the cut. Each blip, averaged over the seven: a ~4.98 kHz tone with a
// partial at two thirds of it, then falling to ~4.1 kHz and held, then a broadband hit. Levels in
// the order read: the tone the strongest under the MATCH, each blip's partials under the tone.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS } = run_board_theme_host_state
const { BURST_BAND, TYPED_END } = run_board_sound_skynet_film
const { family } = run_board_sound_trace
const { at_level, band_hiss, rest, sample_at } = run_board_sound_voice
const { tone } = run_board_sound_shape

// The blip's pitch track, ms from its start: held, falling, held.
const BLIP_PITCH: ReadonlyArray<Knot> = [
	[0, 4975],
	[65, 4975],
	[100, 4120],
	[140, 4170],
]
const BLIP: ReadonlyArray<Partial> = [
	{
		ratio: 1,
		levels: [
			[0, 0],
			[2, 0.57],
			[65, 0.5],
			[75, 0.45],
			[100, 0.67],
			[135, 0.6],
			[145, 0],
		],
	},
	{
		ratio: 2 / 3,
		levels: [
			[0, 0],
			[2, 0.34],
			[62, 0.3],
			[70, 0],
		],
	},
]
const HIT_AT_MS = 140
// The blip's loudest sample against the tone's: its two first partials together.
const BLIP_TOP = 0.91
const BLIP_LAYERS: Sound['layers'] = [
	[{ samples: () => family(BLIP_PITCH, BLIP) }],
	[rest(HIT_AT_MS), at_level(0.6, band_hiss(BURST_BAND, 20, 10, 9006))],
]
// The levels in the ROW, in the film's order — the MATCH the loudest, the tone under it, each blip
// under the tone — with the MATCH at the ROW's loudness. The film's MATCH sounds about four times
// the tone; that gap is narrowed so the tone and the blips stay clearly heard at the board's level:
// the tone at under half the MATCH, the blips at their measured share of the tone.
const ROW_LOUD = 0.11
const TONE_PEAK = 0.05
// The ringing tone in the end sound at the MATCH's main partial's level: under the MATCH as a whole
// and near the tone's level while the row typed.
const RING_LEVEL = 1
const BLIP_SOUND: Sound = { peak: TONE_PEAK * BLIP_TOP, layers: BLIP_LAYERS }
// The tone: lower from the first blip, a short gap, then a little higher on to the cut.
const START_TONE_MS = 1550
const TONE_GAP_MS = 100
// The ROW screen holds 24 ticks after the lane types (`run-board-theme-skynet.ts` → ROW_TAIL), as
// the film's tone rings past the MATCH to the vision's cut.
const RING_MS = 24 * TICK_MS
const BLIP_EVERY_MS = 420
const BLIPS = 7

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

// The blips after the first, at the film's spacing and count, while the row types.
function row_beats(): Array<Cue> {
	return Array.from({ length: BLIPS - 1 }, (_, index) => ({
		at_ms: (index + 1) * BLIP_EVERY_MS,
		sound: BLIP_SOUND,
	}))
}

const ROW_DURING = { peak: TONE_PEAK, from_gain: 1, own: row_tone }
const ROW_START: Sound = BLIP_SOUND

const run_board_sound_skynet_row = {
	RING_MS,
	ROW_DURING,
	ROW_END,
	ROW_START,
	row_beats,
}

export { run_board_sound_skynet_row }
