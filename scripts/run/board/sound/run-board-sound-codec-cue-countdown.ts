import type { ChipNote } from './run-board-sound-codec-spu'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'

// The codec's COUNTDOWN cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { level_at } = run_board_sound_trace

// The countdown's beat on the PS1's SPU (Metal Gear Solid, t1RhdhA-ygM 0.69-1.60 s, scratch countdown,
// 2026-12-10): 22.05 kHz looped samples, the voice's reading of them carrying their images. The blip,
// 1389 Hz's harmonics 1-3 at the clip's levels, held flat and let go; then the tone, 494.2 Hz's
// harmonics 1-8, its pitch register gliding up from half as the clip's does and held, its volume the
// clip's window by window, cut as the clip's is. The tone's timbre moves as the clip's does: one looped
// sample per timbre (COUNTDOWN_TIMBRES), all keyed together on one pitch register, so their partials
// stay in phase, cross-faded by voice volume. Each loop holds whole cycles of every partial
// (COUNTDOWN_TONE_LOOP: 32 of 494.1 Hz). Each envelope is the clip's level over the sample's RMS. No
// noise layer: the noise is the ADPCM's own.
const COUNTDOWN_BLIP_LOOP = 17
const COUNTDOWN_TONE_LOOP = 51
const COUNTDOWN_BLIP_RMS = 0.778
const COUNTDOWN_TONE_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0],
	[1, 0.0275],
	[14, 0.0296],
	[34, 0.0312],
	[54, 0.031],
	[74, 0.0282],
	[94, 0.0241],
	[114, 0.0182],
	[124, 0.0245],
	[144, 0.0201],
	[154, 0.0217],
	[174, 0.0221],
	[184, 0.0189],
	[194, 0.0236],
	[214, 0.0209],
	[254, 0.0221],
	[294, 0.0185],
	[314, 0.0185],
	[334, 0.0145],
	[384, 0.0163],
	[394, 0.0142],
	[434, 0.0149],
	[464, 0.0112],
	[484, 0.008],
	[514, 0.0095],
	[534, 0.0092],
	[584, 0.007],
	[634, 0.0094],
	[664, 0.0064],
	[694, 0.0056],
	[744, 0.0065],
	[784, 0.005],
	[801, 0.005],
	[802, 0],
]
const COUNTDOWN_TONE_SPEED: ReadonlyArray<Knot> = [
	[0, 0.5],
	[24, 0.573],
	[54, 0.678],
	[84, 0.805],
	[104, 0.9005],
	[114, 0.955],
	[124, 0.996],
	[130, 1],
]
// The tone's timbres, each at the note's ms it is heard alone (harmonics 1-8, h2 at 1): the glide's,
// h1 near h2; the hold's start, h3 over h2; its middle, h1 sunk; its end, h3 sunk too.
const COUNTDOWN_TIMBRES: ReadonlyArray<readonly [ms: number, levels: ReadonlyArray<number>]> = [
	[70, [0.79, 1, 0.88, 0.37, 0.168, 0.038, 0.014, 0.013]],
	[230, [0.376, 1, 1.26, 0.335, 0.184, 0.025, 0.013, 0.013]],
	[410, [0.126, 1, 0.76, 0.36, 0.19, 0.056, 0.014, 0.025]],
	[580, [0.178, 1, 0.25, 0.376, 0.13, 0.04, 0.022, 0.025]],
]

// Timbre `index`'s share of the tone: 1 at its ms, falling evenly to 0 at its neighbours' (the first
// whole before its ms, the last after).
function countdown_fade(index: number): Array<Knot> {
	return COUNTDOWN_TIMBRES.flatMap(([ms], other): Array<Knot> =>
		Math.abs(other - index) <= 1 ? [[ms, other === index ? 1 : 0]] : [],
	)
}

// The tone's envelope under timbre `index`'s share, read at every envelope and fade knot.
function countdown_faded(index: number): Array<Knot> {
	const fade = countdown_fade(index)
	const times = new Set([...COUNTDOWN_TONE_ENVELOPE, ...fade].map(([ms]) => ms))

	return [...times]
		.toSorted((left, right) => left - right)
		.map((ms): Knot => [ms, level_at(COUNTDOWN_TONE_ENVELOPE, ms) * level_at(fade, ms)])
}

// The tone's voice for one timbre (the `index`-th), its levels scaled to an RMS of 1.
function countdown_tone([, levels]: (typeof COUNTDOWN_TIMBRES)[number], index: number): ChipNote {
	const harmonics = levels.map((level, at): [number, number] => [at + 1, level])

	return {
		note: {
			instrument: { rate: 22_050, pitch: 494.2, harmonics },
			length: 802,
			gain: Math.SQRT2 / Math.hypot(...levels),
			envelope: countdown_faded(index),
			speed: COUNTDOWN_TONE_SPEED,
			at: 45,
		},
		blocks: COUNTDOWN_TONE_LOOP,
	}
}

const COUNTDOWN_CHIP: ReadonlyArray<ChipNote> = [
	{
		note: {
			instrument: {
				rate: 22_050,
				pitch: 1389,
				harmonics: [
					[1, 1],
					[2, 0.417],
					[3, 0.195],
				],
			},
			length: 36,
			gain: 1 / COUNTDOWN_BLIP_RMS,
			envelope: [
				[0, 0],
				[1, 0.0296],
				[31, 0.0296],
				[36, 0],
			],
		},
		blocks: COUNTDOWN_BLIP_LOOP,
	},
	...COUNTDOWN_TIMBRES.map((timbre, index) => countdown_tone(timbre, index)),
]

const run_board_sound_codec_cue_countdown = { COUNTDOWN_CHIP }

export { run_board_sound_codec_cue_countdown }
