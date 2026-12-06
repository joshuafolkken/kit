import { run_board_sound_shape, type Samples } from './run-board-sound-shape'

// A band a sound is held to: a first-order high-pass at `low_hz` and low-pass at `high_hz`, and, where
// `comb_hz` is given, a comb — the sound added to itself one `1 / comb_hz` later — whose notches fall
// `comb_hz` apart. For a noise burst whose original is not white (`run-board-sound-voice.ts` → `hiss`).

interface Band {
	low_hz: number
	high_hz: number
	comb_hz?: number
}

const { SAMPLE_RATE } = run_board_sound_shape
const RADIANS_PER_CYCLE = Math.PI + Math.PI

// The share of each new sample a first-order filter at `hz` takes.
function share_at(hz: number): number {
	const rc = 1 / (RADIANS_PER_CYCLE * hz)
	const step = 1 / SAMPLE_RATE

	return step / (rc + step)
}

function high_passed(samples: Samples, hz: number): Samples {
	const keep = 1 - share_at(hz)
	const out = new Float64Array(samples.length)

	for (let index = 1; index < samples.length; index += 1) {
		const change = (samples[index] ?? 0) - (samples[index - 1] ?? 0)

		out[index] = keep * ((out[index - 1] ?? 0) + change)
	}

	return out
}

function low_passed(samples: Samples, hz: number): Samples {
	const take = share_at(hz)
	const out = new Float64Array(samples.length)
	let last = 0

	for (const [index, value] of samples.entries()) {
		last += take * (value - last)
		out[index] = last
	}

	return out
}

function combed(samples: Samples, hz: number): Samples {
	const delay = Math.round(SAMPLE_RATE / hz)

	return samples.map((value, index) => value + (samples[index - delay] ?? 0))
}

// `samples` held to `band`, as a new array.
function banded(samples: Samples, band: Band): Samples {
	const passed = low_passed(high_passed(samples, band.low_hz), band.high_hz)

	return band.comb_hz === undefined ? passed : combed(passed, band.comb_hz)
}

const run_board_sound_filter = { banded }

export { run_board_sound_filter }
export type { Band }
