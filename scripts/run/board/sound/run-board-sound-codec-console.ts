import {
	run_board_sound_codec_source,
	type Source,
	type Voice,
} from './run-board-sound-codec-source'
import type { BodyPart, Spectrum } from './run-board-sound-flux-body'
import type { Samples } from './run-board-sound-shape'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'
import type { Sound } from './run-board-sound-voice'

// A codec sound played the way the PS1's SPU plays it: an instrument (a sample, computed from its
// measured harmonic recipe at its native rate) keyed on as a note (a speed, a glide where it moves, an
// ADSR envelope and a length). The SPU's pitch is its sample rate: a note at speed s plays every partial
// and the rate s times higher, so a partial's share of the rate, where it folds and where its image
// lies, never moves with the note (`run-board-sound-codec-source.ts` → `folded`, `image_gain`); its
// Gaussian interpolation's loss is a function of that share alone, so the instrument's measured levels
// carry it. The grain the sample's ADPCM leaves is the instrument's too: its bands move with the speed
// and its level with the envelope. The capture's own hiss is never part of it. Computed, never
// recorded; the instruments and the notes are data apart from this engine
// (`run-board-sound-codec-cue-<cue>.ts`), so a player of note lists can grow on it.
// Where the original hardware has a sound chip, emulate that chip, so an instrument's data is the
// chip's own few values (a sample and its registers): MSX → PSG (AY-3-8910), SCC, FM; PS1 → SPU
// (ADPCM, Gaussian interpolation, ADSR, reverb); Famicom → APU and the cartridge chips (the user's
// rule, 2026-12-09).

// A sample's grain: its noise bands at the sample's native speed and its level against the tone's, its
// band edges at `order` where the clip's bands fall faster than the codec noise's own order
// (`run-board-sound-codec-measured.ts` → `noise_of`).
interface Grain {
	spectrum: Spectrum
	level: number
	seed: number
	order?: number
}

// An instrument: the sample's native rate (none for a chip's oscillator, which folds nothing), its
// fundamental at that rate, its harmonics as [multiple, level] pairs (a fraction for an inharmonic
// partial; the level knots along the sample, in its ms at the native speed, for a sample whose timbre
// moves as it plays, as a recorded sweep's does), each imaged above half the rate where `imaged`, and
// its grain where it has one; its harmonics in cosine phase swept by `pulse`'s share of the Schroeder
// phase where it has one (one click a period, a buzz). An instrument of a computed `wave` alone (a
// spoken word, `run-board-sound-formant.ts`) is that wave at its native rate, coded one-shot.
interface Instrument {
	rate?: number
	pitch: number
	harmonics: ReadonlyArray<readonly [multiple: number, level: number | ReadonlyArray<Knot>]>
	imaged?: boolean
	grain?: Grain
	pulse?: number
	wave?: () => Samples
}

// An SPU envelope, its times in ms: a linear attack to full, an exponential decay to `sustain` (0 to 1),
// held to key-off, then an exponential release to silence.
interface Adsr {
	attack: number
	decay: number
	sustain: number
	release: number
}

// A note: from `at` ms into the sound, the instrument at `speed` (its rate's ratio to the native, knot
// by knot where it glides; 1 where omitted), keyed on for `length` ms, at `gain` (the clip's own
// amplitude, full scale 1), shaped by its ADSR or, where the clip's envelope is no ADSR, its knots.
interface Note {
	instrument: Instrument
	length: number
	gain: number
	envelope: Adsr | ReadonlyArray<Knot>
	speed?: ReadonlyArray<Knot>
	at?: number
}

const { pitch_at } = run_board_sound_trace
// An exponential stretch of the envelope (the SPU's exponential step, each a fixed share of the level
// left): its level halves every 1/HALVINGS of the stretch, so 1/256 of the way is left where it ends,
// and it is knotted at KNOTS shares of the stretch, each double the one before, up to 1, the last knot
// exact.
const HALVINGS = 8
const KNOTS = 4
const HALF = 0.5
const CURVE: ReadonlyArray<readonly [at: number, gone: number]> = Array.from(
	{ length: KNOTS },
	(_, index) => {
		const at = HALF ** (KNOTS - 1 - index)

		return [at, at === 1 ? 1 : 1 - HALF ** (HALVINGS * at)]
	},
)
const FULL_SPEED: ReadonlyArray<Knot> = [[0, 1]]

// An exponential stretch from `from` to `to` over `ms`, starting at `start`, as knots past its start.
function curve(start: number, ms: number, from: number, to: number): Array<Knot> {
	return CURVE.map(([at, gone]) => [start + at * ms, from + (to - from) * gone])
}

// An ADSR keyed on for `length` ms as envelope knots, at full scale 1.
function adsr_knots(adsr: Adsr, length: number): Array<Knot> {
	const { attack, decay, sustain, release } = adsr
	const held = Math.max(length, attack + decay)

	return [
		[0, 0],
		[attack, 1],
		...curve(attack, decay, 1, sustain),
		[held, sustain],
		...curve(held, release, sustain, 0),
	]
}

// A note's envelope knots at its gain.
function envelope_of(note: Note): Array<Knot> {
	const { envelope } = note
	const knots = Array.isArray(envelope) ? envelope : adsr_knots(envelope as Adsr, note.length)

	return knots.map(([ms, level]) => [ms, level * note.gain])
}

// A harmonic's level knots along a note whose sample starts at `speed`: a held level throughout, or the
// sample's knots, each reached `speed` times sooner.
function ratio_of(level: number | ReadonlyArray<Knot>, speed: number): ReadonlyArray<Knot> {
	if (typeof level === 'number') return [[0, level]]

	return level.map(([ms, value]) => [ms / speed, value])
}

// The note's tonal voice: its pitch the instrument's at the note's speed, its rate the native rate at
// the speed it starts at, each harmonic at its level along the sample.
function voice_of(note: Note, envelope: ReadonlyArray<Knot>): Voice {
	const { instrument } = note
	const speed = note.speed ?? FULL_SPEED
	const start = pitch_at(speed, 0)

	return {
		at: note.at ?? 0,
		pitch: speed.map(([ms, ratio]) => [ms, ratio * instrument.pitch]),
		envelope,
		harmonics: instrument.harmonics.map(([multiple, level]) => ({
			multiple,
			ratio: ratio_of(level, start),
		})),
		...(instrument.rate !== undefined && { rate: instrument.rate * pitch_at(speed, 0) }),
		imaged: instrument.imaged === true,
	}
}

// The note's grain: the instrument's bands moving with the note's speed, on the note's envelope at the
// grain's level against the tone's.
function grain_of(note: Note, grain: Grain, envelope: ReadonlyArray<Knot>): BodyPart {
	const top = Math.max(...envelope.map(([, level]) => level))
	const at = note.at ?? 0
	const lead: Array<Knot> = at > 0 ? [[0, 0]] : []
	const part = {
		spectrum: grain.spectrum,
		knots: [...lead, ...envelope.map(([ms, level]): Knot => [ms + at, level / top])],
		seed: grain.seed,
		peak: grain.level * top,
		...(grain.order !== undefined && { order: grain.order }),
	}

	if (note.speed === undefined) return part

	return { ...part, glide: note.speed.map(([ms, ratio]): Knot => [ms + at, ratio]) }
}

// The notes as a source: a voice per note with harmonics, and its grain where its instrument has one
// (an instrument of grain alone is the noise channel).
function source_of(notes: ReadonlyArray<Note>): Source {
	const voices = notes
		.filter((note) => note.instrument.harmonics.length > 0)
		.map((note) => voice_of(note, envelope_of(note)))
	const noises = notes.flatMap((note): Array<BodyPart> => {
		const { grain } = note.instrument

		return grain === undefined ? [] : [grain_of(note, grain, envelope_of(note))]
	})

	return { voices, noises }
}

// The notes as a sound, its loudest sample at `peak`.
function sound_of(notes: ReadonlyArray<Note>, peak: number): Sound {
	return run_board_sound_codec_source.sound_of(source_of(notes), peak)
}

const run_board_sound_codec_console = { adsr_knots, envelope_of, source_of, sound_of }

export { run_board_sound_codec_console }
export type { Adsr, Grain, Instrument, Note }
