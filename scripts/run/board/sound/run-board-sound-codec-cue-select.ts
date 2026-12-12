import type { Note } from './run-board-sound-codec-console'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import {
	run_board_sound_codec_instruments_common,
	type Line,
} from './run-board-sound-codec-instruments-common'
import { run_board_sound_codec_spu, type ChipNote } from './run-board-sound-codec-spu'
import type { Spectrum } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'

// The codec's SELECT cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { SELECT_LINES } = run_board_sound_codec_dial
const { HISS_SEED, HISS_ORDER, hiss_note, CONFIRM_LOCK_RATE, rip_imaged, rip_coded, lines_of } =
	run_board_sound_codec_instruments_common

// The dial's select on the PS1's SPU (Metal Gear Solid, 1gaEOHXsamo 6.2235-6.50 s, scratch select,
// 2026-12-10): three 22.05 kHz looped samples of the clip's tone, each its harmonics 1-4 at the clip's
// levels in that part, keyed one after another: the rise to the ping (1763 Hz, its third harmonic near
// the fundamental), the ping (near-sine), then the hold at the clip's lower 1724 Hz, cut as the clip's
// is and let down through its tail. Each envelope is the clip's fundamental window by window; the
// tail's is the clip's whole level there. Each loop is SELECT_LOOP blocks,
// whole cycles of every partial, long enough that the encoder has settled before the looped copy. No
// noise layer: the clip's broadband body under the tone is left out, the only noise the ADPCM's own.
const SELECT_LOOP = 80

// A select part: a 22.05 kHz looped sample of `pitch`'s harmonics 1-4 at `levels`, on `envelope` from
// `at` ms.
function select_part(
	pitch: number,
	levels: ReadonlyArray<number>,
	envelope: ReadonlyArray<Knot>,
	at: number,
): ChipNote {
	const harmonics = levels.map((level, index): [number, number] => [index + 1, level])

	return {
		note: {
			instrument: { rate: 22_050, pitch, harmonics },
			length: envelope.at(-1)?.[0] ?? 0,
			gain: 1,
			envelope,
			at,
		},
		blocks: SELECT_LOOP,
	}
}

const SELECT_CHIP: ReadonlyArray<ChipNote> = [
	select_part(
		1763,
		[1, 0.495, 0.676, 0.0452],
		[
			[0, 0],
			[5, 0.0000447],
			[10, 0.000141],
			[15, 0.000251],
			[20, 0.000501],
			[25, 0.001],
			[30, 0.00178],
			[47, 0.002],
			[52, 0.00141],
			[55, 0.000501],
			[62, 0.000501],
			[62.5, 0],
		],
		15,
	),
	select_part(
		1763,
		[1, 0.0519, 0.111],
		[
			[0, 0],
			[1, 0.0327],
			[10.5, 0.0327],
			[12, 0],
		],
		77,
	),
	select_part(
		1724,
		[1, 0.204, 0.182, 0.0403],
		[
			[0, 0],
			[1, 0.00141],
			[6, 0.00141],
			[11, 0.000178],
			[16, 0.000708],
			[21, 0.000501],
			[31, 0.000501],
			[36, 0.000562],
			[41, 0.00126],
			[46, 0.002],
			[51, 0.00251],
			[56, 0.00178],
			[61, 0.000891],
			[66, 0.000794],
			[71, 0.00141],
			[76, 0.00224],
			[86, 0.00251],
			[91, 0.00158],
			[96, 0.000794],
			[101, 0.000891],
			[106, 0.00158],
			[111, 0.00355],
			[116, 0.00447],
			[119.5, 0.00447],
			[120.5, 0.000355],
			[127, 0.000355],
			[133, 0.000251],
			[137, 0.000178],
			[141, 0.000158],
			[144, 0.0000794],
			[150, 0.0000447],
			[156, 0.0000398],
			[171, 0.0000316],
			[182, 0.0000251],
			[183, 0],
		],
		89,
	),
]

// The select's noise body, under SELECT_CHIP (the user's experiment, 2026-12-10; coded as the rips
// are in SELECT_RIP_BODY_NOTE): one one-shot 22.05 kHz ADPCM noise sample (the static's path,
// `hiss_note`), its bands the clip's level between the harmonic lines over the holds per 500 Hz, its
// envelope that level window by window (rising with the tone, up at the ping, cut with the hold; none
// in the tail, which SELECT_CHIP's hold note already carries at the clip's whole level), its level
// against the tone read once from the render (scratch select body, 2026-12-10). The clip is digital silence outside the select, so the body is no capture background.
const SELECT_BODY_GAIN = 0.0134
const SELECT_BODY_SPECTRUM: Spectrum = [
	[500, 1000, -11],
	[1000, 1500, -9],
	[1500, 3000, -2.5],
	[3000, 4500, 0],
	[4500, 5000, -3.7],
	[5000, 6000, -5.2],
	[6000, 7000, -11.2],
	[7000, 8000, -20.5],
	[8000, 9000, -33],
]
const SELECT_BODY_NOTE: Note = {
	...hiss_note(
		SELECT_BODY_SPECTRUM,
		[
			[0, 0],
			[12, 0.02],
			[22, 0.07],
			[32, 0.35],
			[40, 0.9],
			[50, 0.8],
			[60, 1],
			[70, 0.9],
			[77, 1],
			[78, 2],
			[88, 2],
			[90, 1.3],
			[100, 0.9],
			[110, 1.2],
			[125, 1.2],
			[150, 1],
			[160, 0.8],
			[190, 0.9],
			[208, 1],
			[209.5, 0],
		],
		0,
	),
	gain: SELECT_BODY_GAIN,
}

// The select in the family of the approved confirm (1gaEOHXsamo 6.2235-6.50 s, the select alone;
// scratch c11 `floor2.ts`, 2026-12-10): SELECT_CHIP's three parts and the clip's lines over them
// (SELECT_RIP_TOPS) with their images at the rips' level, coded as the rips are, and the select's noise body (SELECT_BODY_NOTE) as one one-shot noise sample at
// CONFIRM_LOCK_RATE without error feedback: its bands to 9 kHz, then the clip's images of them at
// 13-20 kHz (between the lines, in dB re its 3-4.5 kHz band, at their mean over the select: the clip's
// own stand 29-37 dB under that band as the parts change). Fed back, the 22.05 kHz body's coding
// noise stood 7-17 dB over the clip at 7-12 kHz, where the clip falls to its floor.

// A line of a tone in Hz, its level re the tone's fundamental.
type HzLine = readonly [hz: number, level: number]

// The clip's lines over the select's 3rd harmonic, the high tone the ear hears (tracked line by line,
// 2026-12-10): per part in SELECT_CHIP's order, each held within 30 Hz and 12-22 dB over the band's
// floor, their images at 15.3-16.4 kHz in the clip too; the rise's and the ping's at their median over
// the part, the hold's 3 dB over it, at the clip's band level there. The body's noise under them
// (SELECT_RIP_BODY_SPECTRUM) is cut by SELECT_RIP_LINE_CUT dB: as noise, 8 dB over the clip's floor
// with no line standing out, they lost the high tone.
const SELECT_RIP_TOPS: ReadonlyArray<ReadonlyArray<HzLine>> = [
	[
		[5750, 0.457],
		[6300, 0.157],
		[6390, 0.195],
		[6740, 0.188],
	],
	[[5730, 0.074]],
	[
		[5820, 0.343],
		[6300, 0.232],
		[6550, 0.202],
		[6670, 0.178],
	],
]
const SELECT_RIP_LINE_CUT = -8
const SELECT_RIP_BODY_SPECTRUM: Spectrum = SELECT_BODY_SPECTRUM.map(function cut([
	low,
	high,
	level,
]): Spectrum[number] {
	return [low, high, low >= 5000 && high <= 7000 ? level + SELECT_RIP_LINE_CUT : level]
})
const SELECT_RIP_IMAGES: Spectrum = [
	[13_000, 14_000, -45],
	[14_000, 15_000, -39],
	[15_000, 16_000, -37],
	[16_000, 17_000, -36],
	[17_000, 18_000, -38],
	[18_000, 19_000, -40],
	[19_000, 20_000, -46],
]
const SELECT_RIP_BODY_NOTE: Note = {
	...SELECT_BODY_NOTE,
	instrument: {
		...SELECT_BODY_NOTE.instrument,
		rate: CONFIRM_LOCK_RATE,
		grain: {
			spectrum: [...SELECT_RIP_BODY_SPECTRUM, ...SELECT_RIP_IMAGES],
			level: 1,
			seed: HISS_SEED,
			order: HISS_ORDER,
		},
	},
}
// The decided select's high lines (the user's ear, 2026-12-10: S1 alone has the clip's clear high tone,
// S2 and S3 sound alike): each SELECT line from SELECT_RIP_HIGH Hz (its 7.05 kHz blip, its 8.86 kHz
// line, its sustained 9.70 kHz line) on its own pitch and envelope, coded as the rips are, at
// SELECT_RIP_HIGH_GAIN: their level against the hold's fundamental as S1's (scratch c48 `sel.ts`).
const SELECT_RIP_HIGH = 7000
const SELECT_RIP_HIGH_GAIN = 0.73
const SELECT_RIP_HIGH_LINE: ReadonlyArray<Line> = [[1, 1]]

// The decided select's lines from SELECT_RIP_HIGH Hz as rip-coded notes.
function select_rip_highs(): Array<ChipNote> {
	return lines_of(SELECT_LINES)
		.filter((note) => note.instrument.pitch >= SELECT_RIP_HIGH)
		.map(function high(note): ChipNote {
			const chip = { note: { ...note, gain: SELECT_RIP_HIGH_GAIN }, blocks: SELECT_LOOP }

			return rip_coded(chip, SELECT_RIP_HIGH_LINE)
		})
}

const SELECT_RIP_CHIP: ReadonlyArray<ChipNote> = [
	...SELECT_CHIP.map(function rip_select(chip, index): ChipNote {
		const { harmonics, pitch } = chip.note.instrument
		const lines = harmonics.map(([multiple, level]): Line => [
			multiple,
			run_board_sound_codec_spu.level_of(level),
		])
		const tops = (SELECT_RIP_TOPS[index] ?? []).map(([hz, level]): Line => [hz / pitch, level])

		return rip_coded(chip, rip_imaged([...lines, ...tops], pitch))
	}),
	{ note: SELECT_RIP_BODY_NOTE, blocks: 0, feedback: [] },
	...select_rip_highs(),
]

const run_board_sound_codec_cue_select = { SELECT_RIP_CHIP }

export { run_board_sound_codec_cue_select }
