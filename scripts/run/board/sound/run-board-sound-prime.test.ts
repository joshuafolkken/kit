import { readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_palettes_rk800 } from './run-board-sound-palettes-rk800'
import { run_board_sound_prime } from './run-board-sound-prime'
import type { Palette } from './run-board-sound-score'
import { run_board_sound_store } from './run-board-sound-store'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'
import { run_board_sound_wav } from './run-board-sound-wav'

// The sounds a ROW or a PROGRESS places whatever its length, kept in memory at a theme's first showing
// and kept in the sound store as one `.f64` entry per theme. Each palette here is made afresh with its
// own sounds, so what one test kept in memory is not kept for the next; the store is a fresh directory.

const { RK800 } = run_board_sound_palettes_rk800
const { length_free_sounds, prime } = run_board_sound_prime
const { is_kept, sound_samples } = run_board_sound_voice
const create_directory = temporary_directory()
const PREFIX = 'run-board-sound-prime-'
const F64_BYTES = Float64Array.BYTES_PER_ELEMENT
const START_HZ = 440
const END_HZ = 660
const PROGRESS_HZ = 880
const state = { directory: '' }

function sound_of(hz: number): Sound {
	return { peak: 1, layers: [[{ tone: { hz, ms: 5, wave: 'sine' } }]] }
}

// A palette named `name` with its own length-free sounds: a row's start and end and a typed end.
function palette_of(name: string): Palette {
	return {
		...RK800,
		name,
		row: { ...RK800.row, start: sound_of(START_HZ), end: sound_of(END_HZ), beats: () => [] },
		progress_end: sound_of(PROGRESS_HZ),
		progress_cues: () => [],
	}
}

// The palette's length-free sounds' samples, made afresh from copies no memo holds.
function fresh_samples(palette: Palette): Array<Array<number>> {
	return length_free_sounds(palette).map((sound) => [...sound_samples(structuredClone(sound))])
}

function entries(): Array<string> {
	return readdirSync(state.directory).filter((file) => file.endsWith('.f64'))
}

// The one `.f64` entry the store holds, overwritten with `bytes`.
function overwritten(bytes: Uint8Array): void {
	const [entry = ''] = entries()

	writeFileSync(path.join(state.directory, entry), bytes)
}

function floats(values: ReadonlyArray<number>): Uint8Array {
	const run = Float64Array.from(values)

	return new Uint8Array(run.buffer, run.byteOffset, run.byteLength)
}

beforeEach(() => {
	state.directory = create_directory(PREFIX)
	vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(state.directory)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_prime.length_free_sounds', () => {
	it('takes the row’s start and end, its beats, the PROGRESS cues and its typed end', () => {
		const sounds = length_free_sounds(RK800)

		expect(sounds).toContain(RK800.row.start)
		expect(sounds).toContain(RK800.row.end)
		expect(sounds).toContain(RK800.progress_end)
	})

	it('reaches both of rk800’s analysis takes through its sample texts', () => {
		const texts = RK800.row.texts ?? []
		const with_clues = texts.map((text) => RK800.row.beats?.(40, text).length ?? 0)

		expect(Math.max(...with_clues)).toBeGreaterThan(Math.min(...with_clues))
	})
})

describe('run_board_sound_prime.prime', () => {
	it('keeps each length-free sound in memory and writes one `.f64` entry', () => {
		const palette = palette_of('first')

		prime(palette)

		expect(length_free_sounds(palette).every((sound) => is_kept(sound))).toBe(true)
		expect(entries()).toStrictEqual([expect.stringMatching(/^first-primed-[\da-f]{12}\.f64$/u)])
	})

	it('reads a stored entry back with no synthesis: the samples are the bytes the store holds', () => {
		prime(palette_of('stored'))
		overwritten(floats([3, 1, 1, 2, 0.25, 0.5, -0.5, 0.75]))
		const palette = palette_of('stored')

		prime(palette)

		expect(length_free_sounds(palette).map((sound) => [...sound_samples(sound)])).toStrictEqual([
			[0.25],
			[0.5],
			[-0.5, 0.75],
		])
	})

	it('reads back the very samples synthesis makes', () => {
		prime(palette_of('same'))
		const palette = palette_of('same')

		prime(palette)

		expect(length_free_sounds(palette).map((sound) => [...sound_samples(sound)])).toStrictEqual(
			fresh_samples(palette),
		)
	})

	it('notes a missing entry under a probe, keeping and writing nothing', () => {
		const palette = palette_of('probed')

		expect(run_board_sound_wav.would_render(() => prime(palette))).toBe(true)
		expect(entries()).toStrictEqual([])
		expect(length_free_sounds(palette).some((sound) => is_kept(sound))).toBe(false)
	})
})

describe('run_board_sound_prime.prime on an entry it cannot use, and again', () => {
	it.each([
		['bytes that are not whole floats', new Uint8Array(F64_BYTES + 1)],
		['a short entry', floats([3, 1, 1, 2, 0.25])],
		['an entry for another count of sounds', floats([2, 1, 1, 0.25, 0.5])],
	])('synthesizes the samples in place of %s', (_case, bytes) => {
		prime(palette_of('broken'))
		overwritten(bytes)
		const palette = palette_of('broken')

		prime(palette)

		expect(length_free_sounds(palette).map((sound) => [...sound_samples(sound)])).toStrictEqual(
			fresh_samples(palette),
		)
	})

	it('reads nothing on a second call', () => {
		const palette = palette_of('again')

		prime(palette)
		const stored = vi.spyOn(run_board_sound_wav, 'stored_bytes')
		const read = vi.spyOn(run_board_sound_store, 'bytes_of')

		prime(palette)

		expect(stored).not.toHaveBeenCalled()
		expect(read).not.toHaveBeenCalled()
	})
})
