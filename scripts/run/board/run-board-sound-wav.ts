import { run_board_sound_name } from './run-board-sound-name'
import { run_board_sound_store } from './run-board-sound-store'
import { run_board_sound_synth, type Note } from './run-board-sound-synth'

// The board's sound cache (joshuafolkken/kit#7944), the same on a terminal and in a browser: each sound
// is named before it is rendered — by its name and a digest of what tells it apart and of the sources
// that render it (`run-board-sound-name.ts`) — found in the store and reused, or rendered once into a
// WAV and written there. A changed sound gets a new name; the old one is pruned by age. Only the store
// differs: files on a terminal (`run-board-sound-store.ts`), IndexedDB in a browser
// (`run-board-web-sound-store.ts`, stood in by `scripts/build/build-board-web.ts`). A store hands out
// a handle for a sound — a path, or a browser's key — that its player opens.

const SAMPLE_RATE = 44_100
const HEADER_BYTES = 44
// The fmt chunk's sample rate: after the RIFF tag, size, WAVE tag, fmt tag, chunk size, format and channels.
const RATE_OFFSET = 24
// The RIFF size counts the bytes after its own field: the header less the `RIFF` tag and the size.
const RIFF_UNCOUNTED_BYTES = 8
const FMT_CHUNK_BYTES = 16
const PCM_FORMAT = 1
const CHANNELS = 1
const BITS_PER_SAMPLE = 16
const BYTES_PER_SAMPLE = 2
const U16_BYTES = 2
const U32_BYTES = 4
const store = run_board_sound_store
const source: { digest: string | undefined } = { digest: undefined }
// joshuafolkken/kit#8897: each sampled sound's handle, resolved once per process, keyed by its scope,
// name, key and rate.
const resolved_paths = new Map<string, string>()
// A probe running (`would_render`) and whether it met a sound still to render.
const probe = { is_active: false, is_missing: false }
// How many sounds this thread rendered for the store, and how many it held back: a board's own thread
// renders none where a preparer renders for it (`run-board-sound-prepare-thread.ts`).
// Who is told as each render ends: nobody but on a preparer's thread, which tells the board, so the
// board measures its silence by one render rather than a theme's (`run-board-sound-prepare-loop.ts`).
// How many sounds could not be rendered or written: a caller that keeps what it resolved keeps no
// failure as a silent sound (`run-board-sound-score.ts` → `track_wav`).
const rendering = { count: 0, misses: 0, failures: 0, told: (): void => undefined }

function failure_count(): number {
	return rendering.failures
}

// `listener` told as each render of this thread ends.
function on_render(listener: () => void): void {
	rendering.told = listener
}

// Whether the board's thread holds back its renders now: a preparer renders the shown theme's sounds
// (`run-board-sound-showing.ts` → `is_withheld`), so a sound it lacks sounds nothing rather than
// render; and how many `held` calls run.
const holding = { is_on: (): boolean => false, depth: 0 }

// Whether a render is held back: by a probe, by the board while a preparer renders for it, or within
// `held`. A caller that keeps what it resolved keeps nothing resolved then, so it resolves again later.
function is_holding(): boolean {
	return probe.is_active || holding.depth > 0 || holding.is_on()
}

function withhold(is_on: () => boolean): void {
	holding.is_on = is_on
}

// What `resolve` gives with every render held back, and whether it met a sound it would have rendered.
function held<T>(resolve: () => T): { value: T; is_missing: boolean } {
	const { misses } = rendering

	holding.depth += 1

	try {
		const value = resolve()

		return { value, is_missing: rendering.misses > misses }
	} finally {
		holding.depth -= 1
	}
}

// A sound rendered to samples on demand: its name, what tells its renderings apart (a pace, say),
// the rate it is rendered at and the rendering itself — no samples for a silent one, which writes
// nothing. The name, key and rate together must tell every rendering apart: the sound is named by them
// before anything is rendered.
interface SampledSound {
	name: string
	key: string
	sample_rate: number
	render: () => Int16Array
}

// A WAV's header fields in order: each a tag, or a little-endian 16- or 32-bit number.
type Field = string | readonly [value: number, bytes: number]

function header_fields(sample_rate: number, data_bytes: number): ReadonlyArray<Field> {
	return [
		'RIFF',
		[HEADER_BYTES - RIFF_UNCOUNTED_BYTES + data_bytes, U32_BYTES],
		'WAVE',
		'fmt ',
		[FMT_CHUNK_BYTES, U32_BYTES],
		[PCM_FORMAT, U16_BYTES],
		[CHANNELS, U16_BYTES],
		[sample_rate, U32_BYTES],
		[sample_rate * BYTES_PER_SAMPLE, U32_BYTES],
		[BYTES_PER_SAMPLE, U16_BYTES],
		[BITS_PER_SAMPLE, U16_BYTES],
		'data',
		[data_bytes, U32_BYTES],
	]
}

// A tag's ASCII characters written from `at`.
function put_tag(view: DataView, at: number, tag: string): number {
	for (let index = 0; index < tag.length; index += 1) {
		view.setUint8(at + index, tag.codePointAt(index) ?? 0)
	}

	return tag.length
}

// `field` written at `at`; the bytes it took.
function put(view: DataView, at: number, field: Field): number {
	if (typeof field === 'string') return put_tag(view, at, field)
	const [value, bytes] = field

	if (bytes === U16_BYTES) view.setUint16(at, value, true)
	else view.setUint32(at, value, true)

	return bytes
}

// 16-bit mono PCM as a WAV file's bytes: the RIFF, fmt and data chunks in order.
function wav_of(samples: Int16Array, sample_rate: number): Uint8Array {
	const wav = new Uint8Array(HEADER_BYTES + samples.length * BYTES_PER_SAMPLE)
	const view = new DataView(wav.buffer)
	const fields = header_fields(sample_rate, samples.length * BYTES_PER_SAMPLE)
	let at = 0

	for (const field of fields) at += put(view, at, field)

	for (const [index, sample] of samples.entries()) {
		view.setInt16(HEADER_BYTES + index * BYTES_PER_SAMPLE, sample, true)
	}

	return wav
}

// The digest of the sources this thread's code renders by, read once: every name it gives carries it.
function digest(): string {
	source.digest ??= store.sources_digest()

	return source.digest
}

// A sound's name, known before it is rendered (`run-board-sound-name.ts`).
function file_name_of(name: string, definition: unknown, extension?: string): string {
	return run_board_sound_name.file_name_of(name, definition, digest(), extension)
}

// A probe meeting a sound still to render: noted, and nothing rendered.
function note_missing(): void {
	probe.is_missing = true
	rendering.misses += 1
}

function used(handle: string): string {
	store.used(handle)

	return handle
}

// The sound rendered and written under `handle`; none for a silent rendering, or while probing or
// holding back, which renders nothing.
function written(handle: string, render: () => Uint8Array | undefined): string | undefined {
	// A probe notes the sound missing, and renders nothing; so does a board holding back.
	if (is_holding()) {
		note_missing()

		return undefined
	}

	rendering.count += 1
	const wav = render()

	rendering.told()
	if (wav === undefined) return undefined
	store.write(handle, wav)

	return handle
}

// The sound named `file_name` in `scope`, rendered and written only when the store does not hold it
// yet; `undefined` for a silent rendering, or when rendering or the write fails, so a bad sound or a
// failing store silences it rather than taking the board down.
function cached_file(
	scope: string,
	file_name: () => string,
	render: () => Uint8Array | undefined,
): string | undefined {
	try {
		const handle = store.handle_of(scope, file_name())

		return store.has(handle) ? used(handle) : written(handle, render)
	} catch {
		rendering.failures += 1

		return undefined
	}
}

// The notes' WAV, written on the first call only.
function cached_wav(
	name: string,
	notes: ReadonlyArray<Note>,
	scope = store.scope(),
): string | undefined {
	return cached_file(
		scope,
		() => file_name_of(name, [notes, SAMPLE_RATE]),
		() => wav_of(run_board_sound_synth.samples_of(notes, SAMPLE_RATE), SAMPLE_RATE),
	)
}

// The sound's WAV in its own rate (joshuafolkken/kit#8365), as bytes; none for a silent rendering.
function sampled_wav(sound: SampledSound): Uint8Array | undefined {
	const samples = sound.render()

	return samples.length === 0 ? undefined : wav_of(samples, sound.sample_rate)
}

// Whether a handle resolved earlier can be played again: its sound is still in the store — pruned by
// another board or unreadable since, it is rendered again, in its own frame. A probe takes it as it
// is, so the preparing mark is never shown for a sound this process resolved before.
function is_reusable(handle: string): boolean {
	return probe.is_active || store.is_kept(handle)
}

// The sound's handle, named by its name, key and rate (`file_name_of`): a sound the store holds is
// returned unrendered, and a missing one is rendered and written. Later calls with the same scope,
// name, key and rate reuse the handle while the store still keeps its sound (`is_reusable`). A handle
// that could not be written is not kept, so the next call tries again.
function resolved_samples(sound: SampledSound, scope = store.scope()): string | undefined {
	const { name, key, sample_rate } = sound
	const memo_key = JSON.stringify([scope, name, key, sample_rate])
	const known = resolved_paths.get(memo_key)

	if (known !== undefined && is_reusable(known)) return known
	const handle = cached_file(
		scope,
		() => file_name_of(name, [name, key, sample_rate]),
		() => sampled_wav(sound),
	)

	if (handle !== undefined) resolved_paths.set(memo_key, handle)

	return handle
}

// The entry `handle` names, at hand; none where there is no handle or the store cannot give it yet.
function held_bytes(handle: string | undefined): Uint8Array | undefined {
	try {
		return handle === undefined ? undefined : store.bytes_of(handle)
	} catch {
		return undefined
	}
}

// Bytes kept in the store under `name` as a `.f64` entry, named as a sampled sound is
// (`resolved_samples`): read back where the store holds them, else made by `make` and written — the
// bytes made returned even where the write fails. A probe makes nothing: an entry not at hand is noted
// missing, so the board shows its preparing mark first (`would_render`).
function stored_bytes(name: string, make: () => Uint8Array): Uint8Array | undefined {
	const made: { bytes: Uint8Array | undefined } = { bytes: undefined }
	const handle = cached_file(
		store.scope(),
		() => file_name_of(name, [name], 'f64'),
		() => {
			made.bytes = make()

			return made.bytes
		},
	)
	const bytes = made.bytes ?? held_bytes(handle)

	if (bytes === undefined && probe.is_active) probe.is_missing = true

	return bytes
}

// Whether `resolve` would render a sound: run with every missing one only noted — none rendered, none
// written — so the board can show its preparing mark before the real call renders them
// (`run-board-preparing.ts`). A sound the store holds is resolved as usual.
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

// Whether a probe runs: a caller that keeps what it resolved keeps nothing a probe left out.
function is_probing(): boolean {
	return probe.is_active
}

// How many sounds this thread has rendered for the store so far.
function render_count(): number {
	return rendering.count
}

// The sample rate a WAV's fmt chunk records, read from its header alone, so a raw-PCM player plays
// each sound at its own rate (joshuafolkken/kit#8365); throws when it cannot be read.
function rate_of(handle: string): number {
	const head = store.head_of(handle, HEADER_BYTES)

	return new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(RATE_OFFSET, true)
}

// A sound to play from a WAV's bytes: the rate its fmt chunk records and its 16-bit samples, copied
// out — the very values the synth rendered, so a sound read back plays as one just rendered.
interface Decoded {
	sample_rate: number
	samples: Int16Array
}

function decoded(wav: Uint8Array): Decoded {
	const data = wav.slice(HEADER_BYTES)
	const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)

	return {
		sample_rate: view.getUint32(RATE_OFFSET, true),
		samples: new Int16Array(data.buffer, data.byteOffset, data.byteLength / BYTES_PER_SAMPLE),
	}
}

const run_board_sound_wav = {
	SAMPLE_RATE,
	HEADER_BYTES,
	cached_wav,
	decoded,
	digest,
	failure_count,
	held,
	is_holding,
	is_probing,
	is_reusable,
	on_render,
	rate_of,
	render_count,
	resolved_samples,
	stored_bytes,
	wav_of,
	withhold,
	would_render,
}

export { run_board_sound_wav, type Decoded, type SampledSound }
