import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// Readings the skynet sound tests take of a rendering: its length, the runs it sounds in, and how
// often a tone crosses zero. Nothing is written and nothing plays.

const { SAMPLE_RATE } = run_board_sound_shape
const { sample_at } = run_board_sound_voice
const MS_PER_SECOND = 1000
const HUNDREDTHS = 100
// A silent stretch longer than this splits two runs; a sine's own zero samples are single.
const GAP_SAMPLES = 24

// A sample count in milliseconds, rounded to a hundredth.
function ms_in(count: number): number {
	return Math.round((count * MS_PER_SECOND * HUNDREDTHS) / SAMPLE_RATE) / HUNDREDTHS
}

function ms_of_sound(sound: Sound): number {
	return ms_in(run_board_sound_voice.sound_samples(sound).length)
}

interface Run {
	at_ms: number
	ms: number
}

// Sample spans [first, last] of the sounding samples, a new span after each long silence.
function is_apart(from: number | undefined, to: number | undefined): boolean {
	return from === undefined || to === undefined || to - from > GAP_SAMPLES
}

function spans_of(samples: Samples): Array<[number, number]> {
	const sounding = [...samples.keys()].filter((index) => samples[index] !== 0)
	const firsts = sounding.filter((index, at) => is_apart(sounding[at - 1], index))
	const lasts = sounding.filter((index, at) => is_apart(index, sounding[at + 1]))

	return firsts.map((first, at) => [first, lasts[at] ?? first])
}

// The stretches that sound, each with its start and its length, split where the samples are exactly
// silent for more than `GAP_SAMPLES`.
function runs_of(samples: Samples): Array<Run> {
	return spans_of(samples).map(([first, last]) => ({
		at_ms: ms_in(first),
		ms: ms_in(last + 1 - first),
	}))
}

// How many times `samples` change sign from `from_ms` to `to_ms`: twice a cycle for a tone.
function crossings(samples: Samples, from_ms: number, to_ms: number): number {
	const part = samples.subarray(sample_at(from_ms), sample_at(to_ms))
	const signs = part.map((value) => Math.sign(value))

	return signs.filter((sign, index) => index > 0 && sign !== signs[index - 1]).length
}

function loudest_between(samples: Samples, from_ms: number, to_ms: number): number {
	return run_board_sound_shape.loudest(samples.subarray(sample_at(from_ms), sample_at(to_ms)))
}

// Cues as they sound — each one's start, peak and samples — so cues built afresh compare by value.
function heard(
	cues: ReadonlyArray<Cue> | undefined,
): Array<{ at_ms: number; peak: number; samples: Samples }> {
	return (cues ?? []).map(({ at_ms, sound }) => ({
		at_ms,
		peak: sound.peak,
		samples: run_board_sound_voice.sound_samples(sound),
	}))
}

const run_board_sound_skynet_fixture = {
	crossings,
	heard,
	loudest_between,
	ms_in,
	ms_of_sound,
	runs_of,
}

export { run_board_sound_skynet_fixture }
