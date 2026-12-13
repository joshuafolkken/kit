import type { Note } from './run-board-sound-codec-console'
import { run_board_sound_codec_console_map } from './run-board-sound-codec-console-map'
import type { Measured, Line as MeasuredLine } from './run-board-sound-codec-measured'
import type { ChipNote } from './run-board-sound-codec-spu'
import type { Spectrum } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'

// The parts more than one codec cue's instruments share (`run-board-sound-codec-instruments.ts` →
// `CHIPS`): their types, levels and note builders.

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { line_note, measured_notes } = run_board_sound_codec_console_map
// The clip's value the fitted cues still read: the static's noise seed (uTocTDcE0PY).
const HISS_SEED = 7
type Line = readonly [multiple: number, level: number]

function amplitude(database: number): number {
	return 10 ** (database / 20)
}

// The static's band-edge order, shared by the cues that build a static note; the static itself:
// `run-board-sound-codec-cue-hiss.ts`.
const HISS_ORDER = 16

// A static note: its noise sample at 22.05 kHz, `spectrum` its bands, on `envelope` from `at` ms.
function hiss_note(spectrum: Spectrum, envelope: ReadonlyArray<Knot>, at: number): Note {
	const grain = { spectrum, level: 1, seed: HISS_SEED, order: HISS_ORDER }

	return {
		instrument: { rate: 22_050, pitch: 0, harmonics: [], grain },
		length: envelope.at(-1)?.[0] ?? 0,
		gain: 1,
		envelope,
		at,
	}
}

// The confirm on the PS1's SPU (Metal Gear Solid, uTocTDcE0PY 10.502 s as the codec comes on and
// 12.238 s as the frequency locks): looped samples of one 1762.5 Hz tone, each loop CONFIRM_LOOP
// blocks, 47 cycles of the tone, so every fold makes whole cycles. A tone drawn without band-limiting
// folds each harmonic over half the 22.05 kHz rate back under it (`confirm_lines`).
type Fold = readonly [harmonic: number, database: number]

const CONFIRM_PITCH = 1762.5
const CONFIRM_RATE = 22_050
const CONFIRM_LOOP = 21
const CONFIRM_AT = 10

// The rate the clean rips' samples are drawn at, the images of a 22.05 kHz sample drawn in as lines.
const CONFIRM_LOCK_RATE = 44_100

// The confirm as the clean rip has it (NhIwPZgpxqc 3.606 s, the SFX alone; scratch c10 `rip.ts`,
// 2026-12-10), the reference the user's ear chose twice over the in-game capture: the dial's bright
// voice (six harmonics of 1762.5 Hz, the 6th the loudest) with the images of a
// 22.05 kHz sample at the rip's levels (CONFIRM_RIP_IMAGES), drawn into one looped sample at
// CONFIRM_LOCK_RATE and unfiltered. Coded without error feedback, its floor flat as the rip's: a
// 22.05 kHz sample raised to meet the interpolation's loss at the 6th lifts the coding noise under it
// against that line. Its envelope is the rip's: a click, the body under it falling slowly, cut at once
// and a quiet tail after. No noise layer: the rip's floor is the ADPCM's own.
const CONFIRM_RIP_HARMONICS: ReadonlyArray<Line> = [
	[1, 0.153],
	[2, 0.147],
	[3, 0.224],
	[4, 0.588],
	[5, 0.265],
	[6, 1],
]
// Each image (CONFIRM_RATE - f of a harmonic) in dB re the 6th harmonic's line, as the rip has them.
const CONFIRM_RIP_IMAGES: ReadonlyArray<Fold> = [
	[6, -2],
	[5, -22],
	[4, -23],
]
const CONFIRM_RIP_LINES: ReadonlyArray<Line> = [
	...CONFIRM_RIP_HARMONICS,
	...CONFIRM_RIP_IMAGES.map(function imaged([harmonic, database]): Line {
		return [CONFIRM_RATE / CONFIRM_PITCH - harmonic, amplitude(database)]
	}),
]

// The clean rips' coding (the user approved CONFIRM_RIP_CHIP by ear, 2026-12-10), for the cues of its
// family: each sample at CONFIRM_LOCK_RATE with the images a 22.05 kHz sample leaves drawn in as
// lines, coded without error feedback, unfiltered. Each image stands RIP_IMAGE_DB re its line at
// RIP_IMAGE_AT, RIP_IMAGE_FALL dB lower for each Hz the line stands under it: the line through the
// confirm rip's three images (CONFIRM_RIP_IMAGES), which the select's rip (1gaEOHXsamo) keeps too
// (its 3rd and 4th harmonics' images within 2 dB of it; scratch c11 `lines.ts`, 2026-12-10).
const RIP_IMAGE_DB = -2
const RIP_IMAGE_AT = 10_575
const RIP_IMAGE_FALL = 0.0046

// `lines` of a tone at `pitch` with each one's image (CONFIRM_RATE - f) at the rips' level.
function rip_imaged(lines: ReadonlyArray<Line>, pitch: number): Array<Line> {
	const images = lines.map(function image([multiple, level]): Line {
		const hz = multiple * pitch
		const database = RIP_IMAGE_DB - RIP_IMAGE_FALL * (RIP_IMAGE_AT - hz)

		return [(CONFIRM_RATE - hz) / pitch, level * amplitude(database)]
	})

	return [...lines, ...images]
}

// `chip` coded as the rips are: at CONFIRM_LOCK_RATE as long, `lines` its sample's lines, no error
// feedback.
function rip_coded(chip: ChipNote, lines: ReadonlyArray<Line>): ChipNote {
	const { instrument } = chip.note
	const rate = instrument.rate ?? CONFIRM_RATE

	return {
		note: {
			...chip.note,
			instrument: { ...instrument, rate: CONFIRM_LOCK_RATE, harmonics: lines },
		},
		blocks: (chip.blocks * CONFIRM_LOCK_RATE) / rate,
		feedback: [],
	}
}

// A measured sound's lines as the console map plays them.
function lines_of(lines: ReadonlyArray<MeasuredLine>): Array<Note> {
	return lines.map((line) => line_note(line))
}

// A measured line's looped sine sample, in blocks: one second at the SPU's 44.1 kHz (28 values a
// block), so every whole-Hz pitch the clips' lines are read at makes whole cycles of the loop.
const MEASURED_LOOP = 1575

// A measured sound (`run-board-sound-codec-measured.ts`) on the SPU as the console map plays it
// (`measured_notes`): each line a looped sine sample MEASURED_LOOP blocks long, its noise a one-shot
// ADPCM grain sample.
function measured_chips(measured: Measured): Array<ChipNote> {
	return measured_notes(measured).map((note) => ({
		note,
		blocks: note.instrument.grain === undefined ? MEASURED_LOOP : 0,
	}))
}

// A fitted noise group as a one-shot ADPCM grain sample: keyed on at `at` ms at its native `rate`, its
// bands' shape on its envelope at `gain`.
function one_shot_noise(
	sample: { rate: number; at: number },
	grain: { seed: number; spectrum: Spectrum },
	gain: number,
	envelope: ReadonlyArray<Knot>,
): ChipNote {
	const { rate, at } = sample

	return {
		note: {
			instrument: {
				rate,
				pitch: 0,
				harmonics: [],
				grain: { ...grain, level: 1, order: HISS_ORDER },
			},
			length: envelope.at(-1)?.[0] ?? 0,
			gain,
			envelope,
			at,
		},
		blocks: 0,
	}
}

// A smeared line's skirt: lines `hz` off it on either side at `share` of its level.
type Skirt = ReadonlyArray<readonly [hz: number, share: number]>

// `line` (a multiple of `pitch` Hz and its level) smeared: it keeps `keep` of its level and gains
// `skirt` on either side, lines whose beats against it roughen the tone (the alert's rough lines,
// `run-board-sound-codec-cue-alert.ts`; the alert's whine, `run-board-sound-codec-cue-alert-whine.ts`).
// Skirt lines on whole loop cycles keep a looped sample's loop whole.
function skirted(
	[multiple, level]: Line,
	pitch: number,
	smear: { keep: number; skirt: Skirt },
): Array<Line> {
	const sides = smear.skirt.flatMap(([off, share]): Array<Line> => [
		[multiple - off / pitch, level * share],
		[multiple + off / pitch, level * share],
	])

	return [[multiple, level * smear.keep], ...sides]
}

const run_board_sound_codec_instruments_common = {
	HISS_SEED,
	amplitude,
	skirted,
	HISS_ORDER,
	hiss_note,
	CONFIRM_PITCH,
	CONFIRM_RATE,
	CONFIRM_LOOP,
	CONFIRM_AT,
	CONFIRM_LOCK_RATE,
	CONFIRM_RIP_LINES,
	rip_imaged,
	rip_coded,
	lines_of,
	measured_chips,
	one_shot_noise,
}

export { run_board_sound_codec_instruments_common }
export type { Line, Fold }
