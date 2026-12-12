import { run_board_sound_shape, type Samples } from './run-board-sound-shape'

// Synthetic signals the `josh board:ear` modules' tests measure (joshuafolkken/kit#9627).

const { SAMPLE_RATE } = run_board_sound_shape
const DOUBLE = 2
const TWO_PI = DOUBLE * Math.PI
const SEED_MULTIPLIER = 16_807
const SEED_MODULUS = 2_147_483_647
const HALF = 0.5
const DEFAULT_AMPLITUDE = 0.25

// A sine at `hz`, `length` samples long.
function sine(hz: number, length: number, amplitude = DEFAULT_AMPLITUDE): Samples {
	return Float64Array.from(
		{ length },
		(_, index) => amplitude * Math.sin((TWO_PI * hz * index) / SAMPLE_RATE),
	)
}

// A tone whose Hz at each sample is `hz_at(seconds)`, its phase the running sum of it.
function swept(hz_at: (seconds: number) => number, length: number): Samples {
	let phase = 0

	return Float64Array.from({ length }, (_, index) => {
		phase += (TWO_PI * hz_at(index / SAMPLE_RATE)) / SAMPLE_RATE

		return DEFAULT_AMPLITUDE * Math.sin(phase)
	})
}

// Deterministic white noise in ±`amplitude`.
function noise(length: number, amplitude = HALF): Samples {
	let seed = 1

	return Float64Array.from({ length }, () => {
		seed = (seed * SEED_MULTIPLIER) % SEED_MODULUS

		return (seed / SEED_MODULUS - HALF) * DOUBLE * amplitude
	})
}

const run_board_sound_ear_fixture = { SAMPLE_RATE, sine, swept, noise }

export { run_board_sound_ear_fixture }
