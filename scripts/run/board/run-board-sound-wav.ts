import { createHash } from 'node:crypto'
import { closeSync, existsSync, openSync, readSync, utimesSync } from 'node:fs'
import path from 'node:path'
import { atomic_write } from '#scripts/lib/atomic-write'
import { usage_state_path } from '#scripts/usage/usage-state-path'
import { run_board_sound_sources } from './run-board-sound-sources'
import { run_board_sound_synth, type Note } from './run-board-sound-synth'

// Synthesized cues saved as WAV files an OS player can open (joshuafolkken/kit#7944). Each sound is
// written once into the josh state directory under a digest of its definition and of the sources that
// render it, so a changed sound gets a new file and an unchanged one reuses the file already there
// without being rendered.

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
const DIGEST_LENGTH = 12
// A cache file's name: a sound's name, a dash, its `DIGEST_LENGTH` hex digest and `.wav`.
const CACHE_FILE = /^[\w-]+-[\da-f]{12}\.wav$/u
const source: { digest: string | undefined } = { digest: undefined }
// joshuafolkken/kit#8897: each sampled sound's path, resolved once per process, keyed by its
// directory, name, key and rate.
const resolved_paths = new Map<string, string>()
// A probe running (`would_render`) and whether it met a file still to render.
const probe = { is_active: false, is_missing: false }

// A sound rendered to samples on demand: its name, what tells its renderings apart (a pace, say),
// the rate it is rendered at and the rendering itself — no samples for a silent one, which writes no
// file. The name, key and rate together must tell every rendering apart: the file is named by them
// before anything is rendered.
interface SampledSound {
	name: string
	key: string
	sample_rate: number
	render: () => Int16Array
}

function u16(value: number): Buffer {
	const field = Buffer.alloc(U16_BYTES)

	field.writeUInt16LE(value)

	return field
}

function u32(value: number): Buffer {
	const field = Buffer.alloc(U32_BYTES)

	field.writeUInt32LE(value)

	return field
}

function format_chunk(sample_rate: number): Buffer {
	return Buffer.concat([
		Buffer.from('fmt '),
		u32(FMT_CHUNK_BYTES),
		u16(PCM_FORMAT),
		u16(CHANNELS),
		u32(sample_rate),
		u32(sample_rate * BYTES_PER_SAMPLE),
		u16(BYTES_PER_SAMPLE),
		u16(BITS_PER_SAMPLE),
	])
}

function data_of(samples: Int16Array): Buffer {
	const data = Buffer.alloc(samples.length * BYTES_PER_SAMPLE)

	for (const [index, sample] of samples.entries()) {
		data.writeInt16LE(sample, index * BYTES_PER_SAMPLE)
	}

	return data
}

// 16-bit mono PCM as a WAV file's bytes: the RIFF, fmt and data chunks in order.
function wav_of(samples: Int16Array, sample_rate: number): Buffer {
	const data = data_of(samples)

	return Buffer.concat([
		Buffer.from('RIFF'),
		u32(HEADER_BYTES - RIFF_UNCOUNTED_BYTES + data.length),
		Buffer.from('WAVE'),
		format_chunk(sample_rate),
		Buffer.from('data'),
		u32(data.length),
		data,
	])
}

// A sound's file name, known before it is rendered: its name and a digest of what tells it apart
// together with the sources that render it (`run-board-sound-sources.ts`), so a changed source names it
// anew and an unchanged one names the file already there.
function file_name_of(name: string, definition: unknown): string {
	source.digest ??= run_board_sound_sources.digest()
	const named = JSON.stringify([definition, source.digest])
	const digest = createHash('sha256').update(named).digest('hex').slice(0, DIGEST_LENGTH)

	return `${name}-${digest}.wav`
}

// Whether `file` has the shape `file_name_of` gives a name: the only files the cache's pruning may
// delete (`run-board-sound-prune.ts`).
function is_cache_file(file: string): boolean {
	return CACHE_FILE.test(file)
}

// A cached file found and reused, its modification time moved to now, so the pruning that deletes the
// files no board has used for a while keeps it; a file that cannot be touched is used as it is.
function used(target: string): string {
	try {
		const now = new Date()

		utimesSync(target, now, now)
	} catch {
		// an untouched file is only pruned sooner, then rendered again
	}

	return target
}

// A missing file met while probing: noted, and nothing rendered or written.
function missed(): undefined {
	probe.is_missing = true
}

// `target` rendered and written; none for a silent rendering, or while probing, which renders nothing.
function written(target: string, render: () => Buffer | undefined): string | undefined {
	const wav = probe.is_active ? missed() : render()

	if (wav === undefined) return undefined
	atomic_write.replace_file(target, wav)

	return target
}

// The WAV at `file_name` in `directory`, rendered and written only when the file is not there yet;
// `undefined` for a silent rendering, or when rendering or the write fails, so a bad sound or a failing
// disk silences it rather than taking the board down.
function cached_file(
	directory: string,
	file_name: () => string,
	render: () => Buffer | undefined,
): string | undefined {
	try {
		const target = path.join(directory, file_name())

		return existsSync(target) ? used(target) : written(target, render)
	} catch {
		return undefined
	}
}

// The notes' WAV path, written on the first call only.
function cached_wav(
	name: string,
	notes: ReadonlyArray<Note>,
	directory = usage_state_path.sounds(),
): string | undefined {
	return cached_file(
		directory,
		() => file_name_of(name, [notes, SAMPLE_RATE]),
		() => wav_of(run_board_sound_synth.samples_of(notes, SAMPLE_RATE), SAMPLE_RATE),
	)
}

// The sound's WAV in its own rate (joshuafolkken/kit#8365), as bytes; none for a silent rendering.
function sampled_wav(sound: SampledSound): Buffer | undefined {
	const samples = sound.render()

	return samples.length === 0 ? undefined : wav_of(samples, sound.sample_rate)
}

// The sound's WAV path, named by its name, key and rate (`file_name_of`): a file already there is
// returned unrendered, and a missing one is rendered and written. Later calls with the same directory,
// name, key and rate reuse the path. A path that could not be written is not kept, so the next call
// tries again.
function resolved_samples(
	sound: SampledSound,
	directory = usage_state_path.sounds(),
): string | undefined {
	const { name, key, sample_rate } = sound
	const memo_key = JSON.stringify([directory, name, key, sample_rate])
	const known = resolved_paths.get(memo_key)

	if (known !== undefined) return known
	const target = cached_file(
		directory,
		() => file_name_of(name, [name, key, sample_rate]),
		() => sampled_wav(sound),
	)

	if (target !== undefined) resolved_paths.set(memo_key, target)

	return target
}

// Whether `resolve` would render a sound: run with every missing file only noted — none rendered,
// none written — so the board can show its preparing mark before the real call renders them
// (`run-board-preparing.ts`). A file already there is resolved as usual.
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

// The sample rate a WAV file's fmt chunk records, read from its header alone, so a raw-PCM player
// plays each file at its own rate (joshuafolkken/kit#8365); throws when the file cannot be read.
function rate_of(file: string): number {
	const header = Buffer.alloc(HEADER_BYTES)
	const descriptor = openSync(file, 'r')

	try {
		readSync(descriptor, header, 0, HEADER_BYTES, 0)
	} finally {
		closeSync(descriptor)
	}

	return header.readUInt32LE(RATE_OFFSET)
}

const run_board_sound_wav = {
	SAMPLE_RATE,
	HEADER_BYTES,
	cached_wav,
	is_cache_file,
	is_probing,
	rate_of,
	resolved_samples,
	wav_of,
	would_render,
}

export { run_board_sound_wav, type SampledSound }
