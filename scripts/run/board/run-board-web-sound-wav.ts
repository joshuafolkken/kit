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
// The keys whose samples are synthesized already.
const rendered = new Set<string>()
// A probe running (`would_render`) and whether it met a sound still to synthesize.
const probe = { is_active: false, is_missing: false }

// `render` run once for `key`, its samples kept and the key counted rendered.
function once(key: string, render: () => Int16Array): () => Int16Array {
	const held: { kept?: Int16Array } = {}

	return () => {
		held.kept ??= render()
		rendered.add(key)

		return held.kept
	}
}

// The key of the sound `definition` tells apart, the sound registered on its first naming. Naming
// synthesizes nothing.
function key_of(name: string, definition: string, sound: (key: string) => WebSound): string {
	const known = keys.get(definition)

	if (known !== undefined) return known
	const key = `${KEY_PREFIX}${name}:${String(keys.size)}`

	keys.set(definition, key)
	sounds.set(key, sound(key))

	return key
}

function cached_wav(name: string, notes: ReadonlyArray<Note>): string | undefined {
	return key_of(name, JSON.stringify([name, notes]), (key) => ({
		sample_rate: SAMPLE_RATE,
		samples: once(key, () => run_board_sound_synth.samples_of(notes, SAMPLE_RATE)),
	}))
}

// A silent rendering plays as no samples (`run-board-web-audio.ts` makes it one silent frame).
function resolved_samples(sound: SampledSound): string | undefined {
	const definition = JSON.stringify([sound.name, sound.key, sound.sample_rate])

	return key_of(sound.name, definition, (key) => ({
		sample_rate: sound.sample_rate,
		samples: once(key, sound.render),
	}))
}

// The sound `key` names synthesized ahead (the player's `warm`); while probing, only noted where it
// would be.
function warmed(key: string): void {
	if (!probe.is_active) {
		sounds.get(key)?.samples()

		return
	}

	if (sounds.has(key) && !rendered.has(key)) probe.is_missing = true
}

// Whether `resolve` would synthesize a sound — here only a warm or a play does (`run-board-sound-wav.ts`
// → `would_render`, the terminal's counterpart).
function would_render(resolve: () => unknown): boolean {
	probe.is_active = true
	probe.is_missing = false

	try {
		resolve()
	} finally {
		probe.is_active = false
	}

	return probe.is_missing
}

function is_probing(): boolean {
	return probe.is_active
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
	is_probing,
	rate_of,
	resolved_samples,
	sound_of,
	warmed,
	would_render,
}

export { run_board_sound_wav }
export type { WebSound }

export { type SampledSound } from './run-board-sound-wav'
