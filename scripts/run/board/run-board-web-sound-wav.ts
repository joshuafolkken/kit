import { run_board_sound_synth, type Note } from './run-board-sound-synth'
import type { SampledSound } from './run-board-sound-wav'

// joshuafolkken/kit#9182: the board's sounds in a browser, in place of `run-board-sound-wav.ts` where
// the view is bundled for one (`scripts/build/build-board-web.ts`). A terminal board renders each sound
// into a WAV file and hands its player the path; a browser has no files, so here a sound's "path" is a
// name of its own (`KEY_PREFIX…`) that the browser's player (`run-board-web-sound-player.ts`) asks back
// for its samples. The synth is the terminal's own (`run-board-sound-synth.ts`), so both sound alike.
//
// **Nothing is rendered until it is asked for**: a score names its sounds freely, and only one played or
// warmed is synthesized — once, then kept.

const SAMPLE_RATE = 44_100
const HEADER_BYTES = 44
const KEY_PREFIX = 'web-sound:'

// A sound a key names: its samples, rendered on the first ask, and the rate they play at.
interface WebSound {
	sample_rate: number
	samples: () => Int16Array
}

const keys = new Map<string, string>()
const sounds = new Map<string, WebSound>()

// `render` run once, its samples kept.
function once(render: () => Int16Array): () => Int16Array {
	const held: { kept?: Int16Array } = {}

	return () => {
		held.kept ??= render()

		return held.kept
	}
}

// The key of the sound `definition` tells apart, the sound registered on its first naming.
function key_of(name: string, definition: string, sound: () => WebSound): string {
	const known = keys.get(definition)

	if (known !== undefined) return known
	const key = `${KEY_PREFIX}${name}:${String(keys.size)}`

	keys.set(definition, key)
	sounds.set(key, sound())

	return key
}

function cached_wav(name: string, notes: ReadonlyArray<Note>): string | undefined {
	return key_of(name, JSON.stringify([name, notes]), () => ({
		sample_rate: SAMPLE_RATE,
		samples: once(() => run_board_sound_synth.samples_of(notes, SAMPLE_RATE)),
	}))
}

function resolved_samples(sound: SampledSound): string | undefined {
	const { name, key, sample_rate } = sound

	return key_of(name, JSON.stringify([name, key, sample_rate]), () => ({
		sample_rate,
		samples: once(sound.render),
	}))
}

function cached_samples(
	name: string,
	samples: Int16Array,
	sample_rate: number,
): string | undefined {
	const key = `${KEY_PREFIX}${name}:${String(sounds.size)}:samples`

	sounds.set(key, { sample_rate, samples: () => samples })

	return key
}

function rate_of(key: string): number {
	return sounds.get(key)?.sample_rate ?? SAMPLE_RATE
}

// The sound `key` names; none for a key this module did not hand out.
function sound_of(key: string): WebSound | undefined {
	return sounds.get(key)
}

const run_board_sound_wav = {
	SAMPLE_RATE,
	HEADER_BYTES,
	cached_samples,
	cached_wav,
	rate_of,
	resolved_samples,
	sound_of,
}

export { run_board_sound_wav }
export type { WebSound }

export { type SampledSound } from './run-board-sound-wav'
