import { readdirSync, statSync, utimesSync } from 'node:fs'
import path from 'node:path'
import { atomic_write } from '#scripts/lib/atomic-write'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_store } from './run-board-sound-store'
import { run_board_sound_wav } from './run-board-sound-wav'

// Bytes kept in the sound store as a `.f64` entry (`stored_bytes`, a theme's primed samples): read back
// where the store holds them, else made and written; a probe makes nothing and notes the entry missing.

const { stored_bytes, would_render } = run_board_sound_wav
const create_directory = temporary_directory()
const PREFIX = 'run-board-sound-wav-stored-'
const MADE = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])
const OLD = new Date('2020-01-01')
const state = { directory: '' }

function made(): Uint8Array {
	return MADE
}

// The one `.f64` entry the store holds.
function entry(): string {
	const file = readdirSync(state.directory).find((name) => name.endsWith('.f64')) ?? ''

	return path.join(state.directory, file)
}

beforeEach(() => {
	state.directory = create_directory(PREFIX)
	vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(state.directory)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_wav.stored_bytes', () => {
	it('makes and writes a missing entry, then reads it back unmade', () => {
		const make = vi.fn(made)

		expect([...(stored_bytes('written', make) ?? [])]).toStrictEqual([...MADE])
		expect(path.basename(entry())).toMatch(/^written-[\da-f]{12}\.f64$/u)
		expect([...(stored_bytes('written', make) ?? [])]).toStrictEqual([...MADE])
		expect(make).toHaveBeenCalledTimes(1)
	})

	it('returns the bytes it made even where the write fails', () => {
		vi.spyOn(atomic_write, 'replace_file').mockImplementation(() => {
			throw new Error('disk full')
		})

		expect(stored_bytes('unwritable', made)).toBe(MADE)
	})

	it('touches an entry it holds, so the pruning keeps it', () => {
		stored_bytes('touched', made)
		utimesSync(entry(), OLD, OLD)

		stored_bytes('touched', made)

		expect(statSync(entry()).mtimeMs).toBeGreaterThan(OLD.getTime())
	})
})

describe('run_board_sound_wav.stored_bytes under a probe', () => {
	it('notes a missing entry, making and writing nothing', () => {
		const make = vi.fn(made)

		expect(would_render(() => stored_bytes('probed', make))).toBe(true)
		expect(make).not.toHaveBeenCalled()
		expect(readdirSync(state.directory)).toStrictEqual([])
	})

	it('takes an entry at hand as stored', () => {
		stored_bytes('at-hand', made)

		expect(would_render(() => stored_bytes('at-hand', made))).toBe(false)
	})

	it('notes an entry the store holds but cannot give yet as missing', () => {
		const name = 'not-at-hand'

		stored_bytes(name, made)
		vi.spyOn(run_board_sound_store, 'bytes_of').mockReturnValue(undefined)
		const make = vi.fn(made)

		expect(would_render(() => stored_bytes(name, make))).toBe(true)
		expect(make).not.toHaveBeenCalled()
	})
})
