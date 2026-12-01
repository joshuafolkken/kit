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
const KEY_PREFIX = 'web-sound:'

// A sound a key names: its samples, rendered on the first ask, and the rate they play at.
interface WebSound {
	sample_rate: number
	samples: () => Int16Array
}

const keys = new Map<string, string>()
const sounds = new Map<string, WebSound>()
// The definitions whose samples are rendered already.
const rendered = new Set<string>()

// `render` run once, its samples kept and its definition counted rendered.
function once(definition: string, render: () => Int16Array): () => Int16Array {
	const held: { kept?: Int16Array } = {}

	return () => {
		held.kept ??= render()
		rendered.add(definition)

		return held.kept
	}
}

function sampled_definition(sound: Omit<SampledSound, 'render'>): string {
	return JSON.stringify([sound.name, sound.key, sound.sample_rate])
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
	const definition = JSON.stringify([name, notes])

	return key_of(name, definition, () => ({
		sample_rate: SAMPLE_RATE,
		samples: once(definition, () => run_board_sound_synth.samples_of(notes, SAMPLE_RATE)),
	}))
}

// A silent rendering plays as no samples (`run-board-web-audio.ts` makes it one silent frame).
function resolved_samples(sound: SampledSound): string | undefined {
	const definition = sampled_definition(sound)

	return key_of(sound.name, definition, () => ({
		sample_rate: sound.sample_rate,
		samples: once(definition, sound.render),
	}))
}

// Whether the sound's samples are synthesized already, so playing or warming it renders nothing.
function is_resolved(sound: Omit<SampledSound, 'render'>): boolean {
	return rendered.has(sampled_definition(sound))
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
	cached_wav,
	is_resolved,
	rate_of,
	resolved_samples,
	sound_of,
}

export { run_board_sound_wav }
export type { WebSound }

export { type SampledSound } from './run-board-sound-wav'
