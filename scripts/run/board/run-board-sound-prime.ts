import type { Palette } from './run-board-sound-score'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'
import { run_board_sound_wav } from './run-board-sound-wav'

// The sounds a ROW or a PROGRESS places whatever its length — the row's start and end, its beats',
// the PROGRESS's cues and its typed end — made ready in memory as a theme is first shown
// (`run-board-live-sound.ts` → `warm`), so a length the board meets later renders only what depends
// on it. Each sound's samples are kept once per process (`run-board-sound-voice.ts` → `kept`), and
// once per version of the sources in the sound store, as one `.f64` entry per theme
// (`run-board-sound-wav.ts` → `stored_bytes`): a first showing whose entry the store holds reads them
// back, and one whose entry is missing synthesizes and writes them under the preparing mark. They are
// kept as 64-bit floats, so every track laid from them is the very track fresh synthesis lays.

const { is_kept, kept, sound_samples } = run_board_sound_voice
// A length long enough that every beat and cue a palette lays out falls within it.
const PRIMED_LETTERS = 40
const F64_BYTES = Float64Array.BYTES_PER_ELEMENT

// The cue sounds a ROW's beats place, over each of the palette's sample texts (`Palette.row.texts`):
// the beats of a palette laid out by the row's own words differ by them.
function beat_sounds(row: Palette['row']): Array<Sound> {
	const texts = row.texts ?? ['']

	return texts.flatMap((text) => (row.beats?.(PRIMED_LETTERS, text) ?? []).map((cue) => cue.sound))
}

function length_free_sounds(palette: Palette): Array<Sound> {
	const { row, progress_end, progress_cues } = palette
	const cues = progress_cues?.(PRIMED_LETTERS) ?? []

	return [
		row.start,
		row.end,
		...beat_sounds(row),
		...cues.map((cue) => cue.sound),
		progress_end ?? row.end,
	]
}

// The sounds, one for each distinct layers: a copy at another peak has the same samples.
function distinct(sounds: ReadonlyArray<Sound>): Array<Sound> {
	return [...new Map(sounds.map((sound) => [sound.layers, sound])).values()]
}

function total(lengths: ReadonlyArray<number>): number {
	return lengths.reduce((sum, length) => sum + length, 0)
}

// The runs of samples as 64-bit floats: their count, each one's length, then each run in turn.
function encoded(runs: ReadonlyArray<ReadonlyArray<number>>): Uint8Array {
	const lengths = runs.map((run) => run.length)
	const values = new Float64Array(1 + runs.length + total(lengths))
	let at = 1 + runs.length

	values.set([runs.length, ...lengths])

	for (const run of runs) {
		values.set(run, at)
		at += run.length
	}

	return new Uint8Array(values.buffer, values.byteOffset, values.byteLength)
}

// `values` cut into runs of `lengths` in turn, each a view of them.
function runs_of(values: Float64Array, lengths: ReadonlyArray<number>): Array<Float64Array> {
	let at = 0

	return lengths.map((length) => {
		const run = values.subarray(at, at + length)

		at += length

		return run
	})
}

// `bytes` as 64-bit floats: a view where they start on a float's alignment, else a copy.
function floats_of(bytes: Uint8Array): Float64Array {
	const aligned = bytes.byteOffset % F64_BYTES === 0 ? bytes : new Uint8Array(bytes)

	return new Float64Array(aligned.buffer, aligned.byteOffset, aligned.byteLength / F64_BYTES)
}

// The runs `encoded` wrote, `count` of them; none where the bytes are not such runs.
function decoded(bytes: Uint8Array, count: number): Array<Float64Array> | undefined {
	if (bytes.byteLength % F64_BYTES !== 0) return undefined
	const values = floats_of(bytes)
	const lengths = [...values.subarray(1, 1 + count)]

	if (values[0] !== count || 1 + count + total(lengths) !== values.length) return undefined

	return runs_of(values.subarray(1 + count), lengths)
}

// A run's floats as the plain numbers a sound's samples are.
function numbers_of(run: Float64Array): Array<number> {
	const numbers = Array.from<number>({ length: run.length })

	for (const [index, value] of run.entries()) numbers[index] = value

	return numbers
}

// Every sound synthesized and kept, their samples encoded for the store.
function synthesized(sounds: ReadonlyArray<Sound>): Uint8Array {
	for (const sound of sounds) kept(sound)

	return encoded(sounds.map((sound) => sound_samples(sound)))
}

// Every sound kept with its samples read back — taken out of the bytes as a track first places them —
// and synthesized where the bytes do not hold them.
function restored(sounds: ReadonlyArray<Sound>, bytes: Uint8Array): void {
	if (sounds.every((sound) => is_kept(sound))) return
	const runs = decoded(bytes, sounds.length)

	for (const [index, sound] of sounds.entries()) {
		const run = runs?.[index]

		kept(sound, run && (() => numbers_of(run)))
	}
}

// Every length-free sound of `palette` kept in memory: read from the store, else synthesized and
// written; a probe (`run-board-sound-wav.ts` → `would_render`) only notes a missing entry.
function prime(palette: Palette): void {
	const sounds = distinct(length_free_sounds(palette))

	if (sounds.every((sound) => is_kept(sound))) return
	const bytes = run_board_sound_wav.stored_bytes(`${palette.name}-primed`, () =>
		synthesized(sounds),
	)

	if (bytes !== undefined) restored(sounds, bytes)
	else if (!run_board_sound_wav.is_probing()) synthesized(sounds)
}

const run_board_sound_prime = { length_free_sounds, prime }

export { run_board_sound_prime }
