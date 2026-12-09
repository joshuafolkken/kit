import { run_board_sound_filter } from './run-board-sound-filter'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'

// A short room reverb in the shape of the PlayStation's sound chip (SPU) reverb: the input low-passed,
// fed into four feedback delays (the room's reflections) each damped by a low-pass in its loop, their
// sum diffused by two all-pass stages, and the result added to the dry sound at its wet share. Set by
// ear, not measured: the clips carry no reverb to read (the user hears one on the codec's OPENING and
// ENDING). Computed, never recorded.

// A reverb's strength: its name (it tells the renderings apart), the wet share added to the dry sound,
// the time its reflections take to fall 60 dB, and the low-pass on its input and in its loops.
interface Reverb {
	name: string
	wet: number
	decay_ms: number
	tone_hz: number
}

/* eslint-disable @typescript-eslint/no-magic-numbers -- a reverb's layout is its numbers */

// The reflections' delays, a small room's (Schroeder's), none a multiple of another so their echoes
// do not pile up on one beat.
const REFLECTION_MS = [29.7, 37.1, 41.1, 43.7] as const
// The diffusers: each an all-pass's delay and its gain.
const DIFFUSERS = [
	{ ms: 5, gain: 0.7 },
	{ ms: 1.7, gain: 0.7 },
] as const
// A reflection falls this far over the reverb's decay time.
const DECAY_DB = 60

/* eslint-enable @typescript-eslint/no-magic-numbers */

const { SAMPLE_RATE } = run_board_sound_shape
const { low_passed, share_at } = run_board_sound_filter
const MS_PER_SECOND = 1000
const DB_PER_DECADE = 20
const DECADE = 10

function samples_in(ms: number): number {
	return Math.round((ms * SAMPLE_RATE) / MS_PER_SECOND)
}

// One reflection: `input` fed back on itself `delay_ms` later, each pass damped by a low-pass at the
// reverb's tone and falling so it is `DECAY_DB` down after its decay time.
function reflected(input: Samples, delay_ms: number, reverb: Reverb): Samples {
	const delay = samples_in(delay_ms)
	const gain = DECADE ** (-(DECAY_DB * delay_ms) / reverb.decay_ms / DB_PER_DECADE)
	const take = share_at(reverb.tone_hz)
	const out = new Float64Array(input.length)
	let damped = 0

	for (const [index, value] of input.entries()) {
		damped += take * ((out[index - delay] ?? 0) - damped)
		out[index] = value + gain * damped
	}

	return out
}

// `input` through an all-pass of `ms` delay and `gain`: every pitch kept at its level, its echoes
// smeared into a denser tail.
function diffused(input: Samples, ms: number, gain: number): Samples {
	const delay = samples_in(ms)
	const out = new Float64Array(input.length)

	for (const [index, value] of input.entries()) {
		const back = index - delay

		out[index] = -gain * value + (input[back] ?? 0) + gain * (out[back] ?? 0)
	}

	return out
}

// The reflections' mean for `input`.
function reflections_of(input: Samples, reverb: Reverb): Samples {
	const out = new Float64Array(input.length)

	for (const ms of REFLECTION_MS) {
		const reflection = reflected(input, ms, reverb)

		for (const [index, value] of reflection.entries()) {
			out[index] = (out[index] ?? 0) + value / REFLECTION_MS.length
		}
	}

	return out
}

// The reverb's wet sound for `dry`, as long as `dry`: the reflections' mean, diffused.
function wet_of(dry: Samples, reverb: Reverb): Samples {
	let out = reflections_of(low_passed(dry, reverb.tone_hz), reverb)

	for (const { ms, gain } of DIFFUSERS) out = diffused(out, ms, gain)

	return out
}

// `dry` with `reverb` added, as a new array as long as `dry`: the tail must die away within it, so the
// track it is laid on leaves the room for it.
function with_reverb(dry: Samples, reverb: Reverb): Samples {
	const wet = wet_of(dry, reverb)

	return dry.map((value, index) => value + reverb.wet * (wet[index] ?? 0))
}

const run_board_sound_reverb = { with_reverb }

export { run_board_sound_reverb }
export type { Reverb }
