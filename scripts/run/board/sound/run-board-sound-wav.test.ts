import { readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { atomic_write } from '#scripts/lib/atomic-write'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Note } from './run-board-sound-synth'
import { run_board_sound_wav, type SampledSound } from './run-board-sound-wav'

// Synthesized PCM is saved once under a name known before it renders: a digest of its definition and
// of the sources that render it.

const { SAMPLE_RATE, HEADER_BYTES, cached_wav, resolved_samples, would_render } =
	run_board_sound_wav

// The WAV as a Buffer, its fields read by offset.
function wav_of(samples: Int16Array, sample_rate: number): Buffer {
	return Buffer.from(run_board_sound_wav.wav_of(samples, sample_rate))
}

const SAMPLES: Int16Array = Int16Array.from([0, 1000, -1000, 32_767])
const DATA_BYTES = 8
const RIFF_SIZE = 44
const BYTE_RATE = 88_200
const OFFSETS = {
	riff_size: 4,
	wave: 8,
	fmt: 12,
	fmt_size: 16,
	format: 20,
	channels: 22,
	sample_rate: 24,
	byte_rate: 28,
	block_align: 32,
	bits: 34,
	data: 36,
	data_size: 40,
} as const
const TAG_BYTES = 4
const NOTES: ReadonlyArray<Note> = [{ pitch: 'C5', ms: 10, wave: 'sine' }]
const CHANGED_NOTES: ReadonlyArray<Note> = [{ pitch: 'D5', ms: 10, wave: 'sine' }]

function tag_at(wav: Buffer, offset: number): string {
	return wav.toString('ascii', offset, offset + TAG_BYTES)
}

const DIRECTORY_PREFIX = 'run-board-sound-wav-'
const create_directory = temporary_directory()

const SOURCES_MODULE = './run-board-sound-sources'

afterEach(() => {
	vi.restoreAllMocks()
	vi.doUnmock(SOURCES_MODULE)
})

describe('run_board_sound_wav.wav_of', () => {
	it('tags the RIFF, fmt and data chunks with sizes matching the PCM length (ac-95209826)', () => {
		const wav = wav_of(SAMPLES, SAMPLE_RATE)

		expect(wav).toHaveLength(HEADER_BYTES + DATA_BYTES)
		expect(tag_at(wav, 0)).toBe('RIFF')
		expect(wav.readUInt32LE(OFFSETS.riff_size)).toBe(RIFF_SIZE)
		expect(tag_at(wav, OFFSETS.wave)).toBe('WAVE')
		expect(tag_at(wav, OFFSETS.fmt)).toBe('fmt ')
		expect(tag_at(wav, OFFSETS.data)).toBe('data')
		expect(wav.readUInt32LE(OFFSETS.data_size)).toBe(DATA_BYTES)
	})

	it('describes 16-bit mono PCM at the sample rate', () => {
		const wav = wav_of(SAMPLES, SAMPLE_RATE)

		expect(wav.readUInt32LE(OFFSETS.fmt_size)).toBe(16)
		expect(wav.readUInt16LE(OFFSETS.format)).toBe(1)
		expect(wav.readUInt16LE(OFFSETS.channels)).toBe(1)
		expect(wav.readUInt32LE(OFFSETS.sample_rate)).toBe(SAMPLE_RATE)
		expect(wav.readUInt32LE(OFFSETS.byte_rate)).toBe(BYTE_RATE)
		expect(wav.readUInt16LE(OFFSETS.block_align)).toBe(2)
		expect(wav.readUInt16LE(OFFSETS.bits)).toBe(16)
	})

	it('stores the samples little-endian after the header', () => {
		const wav = wav_of(SAMPLES, SAMPLE_RATE)
		const stored = SAMPLES.map((_, index) => wav.readInt16LE(HEADER_BYTES + index + index))

		expect([...stored]).toStrictEqual([...SAMPLES])
	})
})

describe('run_board_sound_wav.cached_wav', () => {
	let directory = ''

	beforeEach(() => {
		directory = create_directory(DIRECTORY_PREFIX)
	})

	it('writes the WAV file into the directory and returns its path', () => {
		const target = cached_wav('chime', NOTES, directory)

		expect(target).toBeDefined()
		expect(path.dirname(target ?? '')).toBe(directory)
		expect(tag_at(readFileSync(target ?? ''), 0)).toBe('RIFF')
	})

	it('reuses the file on a second call without writing it again (ac-a86c81d9)', () => {
		const write = vi.spyOn(atomic_write, 'replace_file')
		const first = cached_wav('chime', NOTES, directory)
		const second = cached_wav('chime', NOTES, directory)

		expect(second).toBe(first)
		expect(write).toHaveBeenCalledOnce()
	})

	it('names a changed definition differently (ac-3d6409ea)', () => {
		const original = cached_wav('chime', NOTES, directory)
		const changed = cached_wav('chime', CHANGED_NOTES, directory)

		expect(changed).toBeDefined()
		expect(changed).not.toBe(original)
	})
})

// joshuafolkken/kit#8897: a sampled sound's path is resolved once per process for its directory, name,
// key and rate.
const TONE_RATE = 48_000

// A tone rendered from these samples, under its key.
function tone(key: string, samples: Int16Array = SAMPLES, sample_rate = TONE_RATE): SampledSound {
	return { name: 'tone', key, sample_rate, render: () => samples }
}

// joshuafolkken/kit#8365: rendered samples at their own rate, named by name, key and rate before they
// render.
describe('run_board_sound_wav.resolved_samples naming', () => {
	let directory = ''

	beforeEach(() => {
		directory = create_directory(DIRECTORY_PREFIX)
	})

	it('writes the samples at their rate', () => {
		const bytes = readFileSync(resolved_samples(tone('a'), directory) ?? '')

		expect(bytes.readUInt32LE(OFFSETS.sample_rate)).toBe(TONE_RATE)
		expect(bytes).toStrictEqual(wav_of(SAMPLES, TONE_RATE))
	})

	it('names a sound by its name, key and rate, and reuses the file unrendered (ac-089f34f5)', async () => {
		const first = resolved_samples(tone('b'), directory)

		vi.resetModules()
		const fresh = await import('./run-board-sound-wav')
		const sound = tone('b')
		const render = vi.spyOn(sound, 'render')

		expect(fresh.run_board_sound_wav.resolved_samples(sound, directory)).toBe(first)
		expect(render).not.toHaveBeenCalled()
	})

	it('names another key or another rate differently', () => {
		const first = resolved_samples(tone('c'), directory)
		const other_key = resolved_samples(tone('d'), directory)
		const other_rate = resolved_samples(tone('c', SAMPLES, SAMPLE_RATE), directory)

		expect([other_key, other_rate]).not.toContain(first)
	})
})

describe('run_board_sound_wav.resolved_samples silence', () => {
	it('writes nothing for a silent rendering', () => {
		const silent = tone('e', new Int16Array())

		expect(resolved_samples(silent, create_directory(DIRECTORY_PREFIX))).toBeUndefined()
	})
})

describe('run_board_sound_wav.resolved_samples reuse', () => {
	it('touches a file it reuses, so the prune keeps it', async () => {
		const directory = create_directory(DIRECTORY_PREFIX)
		const file = resolved_samples(tone('f'), directory) ?? ''
		const old = new Date('2020-01-01')

		utimesSync(file, old, old)
		vi.resetModules()
		const fresh = await import('./run-board-sound-wav')

		fresh.run_board_sound_wav.resolved_samples(tone('f'), directory)

		expect(statSync(file).mtimeMs).toBeGreaterThan(old.getTime())
	})
})

// A board that runs for days, beside others whose prune deletes the files unused for 30 days.
describe('run_board_sound_wav.resolved_samples days later', () => {
	const DAYS_MS = 2 * 86_400_000

	afterEach(() => {
		vi.useRealTimers()
	})

	function days_pass(): void {
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + DAYS_MS })
	}

	it('touches a file it still uses, so another board’s prune keeps it', () => {
		const directory = create_directory(DIRECTORY_PREFIX)
		const sound = tone('days-a')
		const file = resolved_samples(sound, directory) ?? ''
		const old = new Date(0)

		utimesSync(file, old, old)
		days_pass()
		resolved_samples(sound, directory)

		expect(statSync(file).mtimeMs).toBeGreaterThan(old.getTime())
	})

	it('renders a pruned file again, as the board goes on, with no preparing mark', () => {
		const directory = create_directory(DIRECTORY_PREFIX)
		const sound = tone('days-b')
		const file = resolved_samples(sound, directory) ?? ''

		rmSync(file)
		days_pass()

		expect(would_render(() => resolved_samples(sound, directory))).toBe(false)
		expect(resolved_samples(sound, directory)).toBe(file)
		expect(readFileSync(file)).toStrictEqual(wav_of(SAMPLES, TONE_RATE))
	})
})

// The probe the preparing mark is decided by: missing sounds noted, nothing rendered or written.
describe('run_board_sound_wav.would_render', () => {
	it('is true for a missing sound and renders and writes nothing', () => {
		const directory = create_directory(DIRECTORY_PREFIX)
		const sound = tone('g')
		const render = vi.spyOn(sound, 'render')
		const write = vi.spyOn(atomic_write, 'replace_file')

		expect(would_render(() => resolved_samples(sound, directory))).toBe(true)
		expect(render).not.toHaveBeenCalled()
		expect(write).not.toHaveBeenCalled()
		expect(run_board_sound_wav.is_probing()).toBe(false)
	})

	it('is false once the sound is there', () => {
		const directory = create_directory(DIRECTORY_PREFIX)

		resolved_samples(tone('h'), directory)

		expect(would_render(() => resolved_samples(tone('h'), directory))).toBe(false)
	})
})

describe('run_board_sound_wav.decoded', () => {
	it('reads back the rate and the very samples written', () => {
		const sound = run_board_sound_wav.decoded(run_board_sound_wav.wav_of(SAMPLES, TONE_RATE))

		expect(sound.sample_rate).toBe(TONE_RATE)
		expect([...sound.samples]).toStrictEqual([...SAMPLES])
	})
})

describe('run_board_sound_wav.resolved_samples', () => {
	let directory = ''

	beforeEach(() => {
		directory = create_directory(DIRECTORY_PREFIX)
	})

	it('ac-981052aa renders the samples once and returns the same path again', () => {
		const sound = tone('50')
		const render = vi.spyOn(sound, 'render')
		const first = resolved_samples(sound, directory)

		expect(resolved_samples(sound, directory)).toBe(first)
		expect(render).toHaveBeenCalledOnce()
		expect(readFileSync(first ?? '')).toStrictEqual(wav_of(SAMPLES, TONE_RATE))
	})

	it('ac-2ee40241 resolves another directory alike and other samples under another name', () => {
		const first = path.basename(resolved_samples(tone('50'), directory) ?? '')
		const other = create_directory(DIRECTORY_PREFIX)
		const moved = resolved_samples(tone('50'), other) ?? ''
		const reshaped = resolved_samples(tone('60', SAMPLES.subarray(1)), directory) ?? ''

		expect(path.dirname(moved)).toBe(other)
		expect(path.basename(moved)).toBe(first)
		expect(path.basename(reshaped)).not.toBe(first)
	})

	it('keeps no path that could not be written, so the next call renders again', () => {
		const sound = tone('70')
		const render = vi.spyOn(sound, 'render')
		const write = vi.spyOn(atomic_write, 'replace_file').mockImplementationOnce(() => {
			throw new Error('disk full')
		})

		expect(resolved_samples(sound, directory)).toBeUndefined()
		expect(resolved_samples(sound, directory)).toBeDefined()
		expect(render).toHaveBeenCalledTimes(2)
		expect(write).toHaveBeenCalledTimes(2)
	})
})

// joshuafolkken/kit#8365: a raw-PCM player plays each WAV at the rate its header records.
describe('run_board_sound_wav.rate_of', () => {
	it('reads each file’s rate back from its header', () => {
		const RATE = 48_000
		const directory = create_directory(DIRECTORY_PREFIX)
		const click = resolved_samples(tone('click', SAMPLES, RATE), directory) ?? ''
		const cue = cached_wav('cue', NOTES, directory) ?? ''

		expect(run_board_sound_wav.rate_of(click)).toBe(RATE)
		expect(run_board_sound_wav.rate_of(cue)).toBe(SAMPLE_RATE)
		expect(() => run_board_sound_wav.rate_of(path.join(directory, 'missing.wav'))).toThrow()
	})
})

describe('run_board_sound_wav persistent cache', () => {
	it('skips synthesis when a fresh module reuses persistent audio (ac-68d0a7ed)', async () => {
		const directory = create_directory(DIRECTORY_PREFIX)
		const first = cached_wav('chime', NOTES, directory)

		vi.resetModules()
		const fresh = await import('./run-board-sound-wav')
		const synth = await import('./run-board-sound-synth')
		const samples = vi.spyOn(synth.run_board_sound_synth, 'samples_of')
		const second = fresh.run_board_sound_wav.cached_wav('chime', NOTES, directory)

		expect(second).toBe(first)
		expect(samples).not.toHaveBeenCalled()
	})

	it('names the same notes differently when the synthesis source changes (ac-68d0a7ed)', async () => {
		const directory = create_directory(DIRECTORY_PREFIX)
		const original = cached_wav('chime', NOTES, directory)

		vi.resetModules()
		vi.doMock(SOURCES_MODULE, () => ({
			run_board_sound_sources: { digest: () => 'changed sources' },
		}))
		const fresh = await import('./run-board-sound-wav')

		const reshaped = fresh.run_board_sound_wav.cached_wav('chime', NOTES, directory)

		expect(reshaped).toBeDefined()
		expect(reshaped).not.toBe(original)
	})
})

describe('run_board_sound_wav.cached_wav on failure', () => {
	let directory = ''

	beforeEach(() => {
		directory = create_directory(DIRECTORY_PREFIX)
	})

	it('returns undefined instead of throwing when the write fails (ac-fc55c10f)', () => {
		const blocked = path.join(directory, 'not-a-directory')

		writeFileSync(blocked, '')

		expect(cached_wav('chime', NOTES, blocked)).toBeUndefined()
	})

	it('returns undefined instead of throwing when a note cannot be synthesized', () => {
		const unknown: ReadonlyArray<Note> = [{ pitch: 'H9', ms: 10, wave: 'sine' }]

		expect(cached_wav('chime', unknown, directory)).toBeUndefined()
	})
})
