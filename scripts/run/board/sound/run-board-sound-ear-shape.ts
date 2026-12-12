import { run_board_sound_ear_fft } from './run-board-sound-ear-fft'
import { run_board_sound_ear_frames } from './run-board-sound-ear-frames'
import { run_board_sound_ear_lines } from './run-board-sound-ear-lines'
import type { Samples } from './run-board-sound-shape'

// A cue's outline under `josh board:ear` (joshuafolkken/kit#9627), promoted from the fitters' scratch:
// its attack, its length, its tail after it ends and the share of it that is tonal lines
// ([check](theme-sound-check.md) → "Lessons from ear reviews" 2, 3 and 6).

interface Attack {
	// Where the note first reaches 10 % of its peak.
	start_ms: number
	// From there to 90 % of its peak.
	rise_ms: number
}

interface Tail {
	after_ms: number
	// The level then in dB re the peak.
	level_db: number
}

interface Shape {
	attack: Attack
	// The time from the first to the last envelope frame within `LENGTH_DB` of the peak.
	length_ms: number
	tail: Array<Tail>
	// The lines' share of the power over the frames that sound, 1 for pure tones.
	tonal_share: number
}

const { at, decibels } = run_board_sound_ear_fft
const { envelope, ENVELOPE_MS } = run_board_sound_ear_frames
const { frame_powers, lines_of, line_power, TRACK_FRAME } = run_board_sound_ear_lines
const ONSET_SHARE = 0.1
const RISEN_SHARE = 0.9
// The note's peak is the loudest frame this long after its onset.
const NOTE_MS = 200
const LENGTH_DB = -40
const END_DB = -20
const TAIL_AFTER_MS = '50 100 200 400'.split(' ').map(Number)
// A frame sounds when its power is past this share of the loudest frame's.
const SOUNDING_SHARE = 0.01
const SQUARE = 2
const DECADE = 10
const DECIBELS_PER_LEVEL_DECADE = 20

function peak_of(levels: ReadonlyArray<number>): number {
	return Math.max(0, ...levels)
}

// The first frame from `from` at or past `level`, the end where none is.
function first_over(levels: ReadonlyArray<number>, level: number, from = 0): number {
	const index = levels.findIndex((value, frame) => frame >= from && value >= level)

	return index === -1 ? levels.length : index
}

// The level `value` stands at re `peak` in dB.
function relative_database(value: number, peak: number): number {
	return decibels(value ** SQUARE) - decibels(peak ** SQUARE)
}

function attack(levels: ReadonlyArray<number>): Attack {
	const onset = first_over(levels, ONSET_SHARE * peak_of(levels))
	const note = peak_of(levels.slice(onset, onset + NOTE_MS / ENVELOPE_MS))
	const start = first_over(levels, ONSET_SHARE * note)
	const risen = first_over(levels, RISEN_SHARE * note, start)

	return { start_ms: start * ENVELOPE_MS, rise_ms: (risen - start) * ENVELOPE_MS }
}

function last_over(levels: ReadonlyArray<number>, level: number): number {
	return levels.findLastIndex((value) => value >= level)
}

// The envelope level `decibel` dB re `peak`.
function level_at(peak: number, decibel: number): number {
	return peak * DECADE ** (decibel / DECIBELS_PER_LEVEL_DECADE)
}

// 0 for silence, whose every frame would otherwise stand at its peak.
function length_ms(levels: ReadonlyArray<number>): number {
	const peak = peak_of(levels)
	const floor = level_at(peak, LENGTH_DB)
	const last = last_over(levels, floor)

	return peak === 0 ? 0 : (last - first_over(levels, floor) + 1) * ENVELOPE_MS
}

// The points inside the WAV only: one past its end would read as silence the sound need not have.
function tail(levels: ReadonlyArray<number>): Array<Tail> {
	const peak = peak_of(levels)
	const end = last_over(levels, level_at(peak, END_DB))
	const inside = TAIL_AFTER_MS.filter((after_ms) => end + after_ms / ENVELOPE_MS < levels.length)

	return inside.map((after_ms) => ({
		after_ms,
		level_db: relative_database(at(levels, end + after_ms / ENVELOPE_MS), peak),
	}))
}

function total_of(power: Float64Array): number {
	return power.reduce((sum, value) => sum + value, 0)
}

function tonal_of(power: Float64Array): number {
	const lines = lines_of(power, TRACK_FRAME)

	return lines.reduce((sum, line) => sum + line_power(power, TRACK_FRAME, line.hz), 0)
}

function tonal_share(samples: Samples): number {
	const powers = frame_powers(samples)
	const totals = powers.map((power) => total_of(power))
	const floor = SOUNDING_SHARE * Math.max(0, ...totals)
	const sounding = powers.filter((_, frame) => at(totals, frame) >= floor && floor > 0)
	const total = sounding.reduce((sum, power) => sum + total_of(power), 0)

	return total === 0 ? 0 : sounding.reduce((sum, power) => sum + tonal_of(power), 0) / total
}

function shape(samples: Samples): Shape {
	const levels = envelope(samples)

	return {
		attack: attack(levels),
		length_ms: length_ms(levels),
		tail: tail(levels),
		tonal_share: tonal_share(samples),
	}
}

const run_board_sound_ear_shape = { attack, tail, shape }

export { run_board_sound_ear_shape, type Attack, type Shape, type Tail }
