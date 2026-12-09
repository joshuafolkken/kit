import {
	run_board_sound_codec_console,
	type Instrument,
	type Note,
} from './run-board-sound-codec-console'
import type { Line, Measured } from './run-board-sound-codec-measured'
import type { Source, Voice } from './run-board-sound-codec-source'
import type { BodyPart } from './run-board-sound-flux-body'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'
import type { Sound } from './run-board-sound-voice'

// A codec sound read as it is into console notes (`run-board-sound-codec-console.ts`), for a cue with no
// instrument fitted of its own yet: a measured line as a sine instrument on its own pitch and envelope,
// a source voice as its instrument with each harmonic held at its level where the voice is loudest, and
// every noise as a grain-only instrument, the noise channel. A cue read this way plays close to its
// measured or source sound but is a poor console fit: a sine per line is no sample, and a line's own
// pitch track stands where one instrument at a speed would.

const { level_at } = run_board_sound_trace

// A pitch track as a speed against its first pitch.
function speed_of(pitch: ReadonlyArray<Knot>): Array<Knot> {
	const first = pitch[0]?.[1] ?? 1

	return pitch.map(([ms, hz]) => [ms, hz / first])
}

// The knots' last time.
function end_of(knots: ReadonlyArray<Knot>): number {
	return knots.at(-1)?.[0] ?? 0
}

// A measured line as a note of a sine instrument.
function line_note(line: Line): Note {
	return {
		instrument: { pitch: line.pitch[0]?.[1] ?? 0, harmonics: [[1, 1]] },
		length: end_of(line.level),
		gain: 1,
		envelope: line.level,
		speed: speed_of(line.pitch),
		at: line.at,
	}
}

// A noise as a note of a grain-only instrument: its envelope at full scale 1, its peak the grain's.
function noise_note(part: BodyPart): Note {
	const top = Math.max(...part.knots.map(([, level]) => level))
	const instrument: Instrument = {
		pitch: 0,
		harmonics: [],
		grain: { spectrum: part.spectrum, level: part.peak, seed: part.seed },
	}
	const note = {
		instrument,
		length: end_of(part.knots),
		gain: 1,
		envelope: part.knots.map(([ms, level]): Knot => [ms, level / top]),
	}

	return part.glide === undefined ? note : { ...note, speed: part.glide }
}

// A measured sound as notes: its lines, its noise and its upper noise where given.
function measured_notes(measured: Measured): Array<Note> {
	const { lines, noise, upper } = measured
	const uppers = upper === undefined ? [] : [noise_note(upper)]

	return [...lines.map((line) => line_note(line)), noise_note(noise), ...uppers]
}

// The time a voice's envelope is loudest.
function loudest_ms(envelope: ReadonlyArray<Knot>): number {
	const top = Math.max(...envelope.map(([, level]) => level))

	return envelope.find(([, level]) => level === top)?.[0] ?? 0
}

// A source voice as a note of its instrument, each harmonic at its level where the voice is loudest.
function voice_note(voice: Voice): Note {
	const ms = loudest_ms(voice.envelope)
	const instrument: Instrument = {
		pitch: voice.pitch[0]?.[1] ?? 0,
		harmonics: voice.harmonics.map(({ multiple, ratio }) => [multiple, level_at(ratio, ms)]),
		...(voice.rate !== undefined && { rate: voice.rate }),
		imaged: voice.imaged === true,
	}

	return {
		instrument,
		length: end_of(voice.envelope),
		gain: 1,
		envelope: voice.envelope,
		speed: speed_of(voice.pitch),
		at: voice.at,
	}
}

// A source as notes: its voices and its noises.
function source_notes(source: Source): Array<Note> {
	return [
		...source.voices.map((voice) => voice_note(voice)),
		...source.noises.map((noise) => noise_note(noise)),
	]
}

// A measured sound played on the console, its loudest sample at `peak`.
function measured_sound(measured: Measured, peak: number): Sound {
	return run_board_sound_codec_console.sound_of(measured_notes(measured), peak)
}

// A source played on the console, its loudest sample at `peak`.
function source_sound(source: Source, peak: number): Sound {
	return run_board_sound_codec_console.sound_of(source_notes(source), peak)
}

const run_board_sound_codec_console_map = {
	measured_notes,
	measured_sound,
	source_notes,
	source_sound,
	speed_of,
}

export { run_board_sound_codec_console_map }
