import { mkdirSync, readdirSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_sound_prune } from './run-board-sound-prune'

// The sound cache pruned of files unused for 30 days, and nothing else.

const create_directory = temporary_directory()
const PREFIX = 'run-board-sound-prune-'
const NOW = Date.UTC(2026, 11, 1)
const MS_PER_DAY = 86_400_000
const FRESH = 'wopr-notice-ba9876543210.wav'
const OTHER = 'notes.txt'
const UNNAMED = 'wopr-notice.wav'
const FOLDER = 'old-0123456789ab.wav'

// A file in `directory` last touched `age_days` before `NOW`, `bytes` long.
function made(directory: string, name: string, age_days: number, bytes = 1): void {
	const file = path.join(directory, name)
	const at = new Date(NOW - age_days * MS_PER_DAY)

	writeFileSync(file, 'x'.repeat(bytes))
	utimesSync(file, at, at)
}

// A cache file's name for `index`, its digest unique to it.
function cached(index: number): string {
	return `rk800-row-${String(index).padStart(12, '0')}.wav`
}

describe('run_board_sound_prune.prune — the size cap', () => {
	const BYTES = 100

	it('deletes the least recently used past the cap, newest kept first', async () => {
		const directory = create_directory(PREFIX)

		for (const index of [2, 3, 4, 5]) made(directory, cached(index), index, BYTES)

		expect(await run_board_sound_prune.prune(directory, NOW, BYTES * 2)).toBe(2)
		expect(new Set(readdirSync(directory))).toStrictEqual(new Set([cached(2), cached(3)]))
	})

	it('keeps every file used within a day, past the cap or not', async () => {
		const directory = create_directory(PREFIX)
		const in_use = [0.1, 0.5, 0.9]

		for (const [index, age] of in_use.entries()) made(directory, cached(index), age, BYTES)
		made(directory, cached(9), 3, BYTES)

		expect(await run_board_sound_prune.prune(directory, NOW, BYTES)).toBe(1)
		expect(readdirSync(directory)).toHaveLength(in_use.length)
	})

	it('caps the cache at 256 MB', () => {
		expect(run_board_sound_prune.MAX_BYTES).toBe(256_000_000)
	})
})

// A write's staging file for `target` (`atomic-write.ts`): process id, UUID, `.tmp`.
function staging(target: string): string {
	return `${target}.4242.0b4c3a8e-5f6d-4e7a-9b1c-2d3e4f5a6b7c.tmp`
}

describe('run_board_sound_prune.prune — staging files a writer left behind', () => {
	it('deletes a cache file’s staging file a day old, and keeps a newer one and any other', async () => {
		const directory = create_directory(PREFIX)
		const kept = [staging(cached(2)), staging(OTHER)]

		made(directory, staging(cached(1)), 1.5)
		made(directory, kept[0] ?? '', 0.5)
		made(directory, kept[1] ?? '', 400)

		expect(await run_board_sound_prune.prune(directory, NOW)).toBe(1)
		expect(new Set(readdirSync(directory))).toStrictEqual(new Set(kept))
	})
})

describe('run_board_sound_prune.prune', () => {
	it('deletes cache files unused past the age and keeps the rest', async () => {
		const directory = create_directory(PREFIX)

		made(directory, 'wopr-notice-0123456789ab.wav', 45)
		made(directory, FRESH, 29)
		made(directory, OTHER, 400)
		made(directory, UNNAMED, 400)
		mkdirSync(path.join(directory, FOLDER))

		expect(await run_board_sound_prune.prune(directory, NOW)).toBe(1)
		expect(new Set(readdirSync(directory))).toStrictEqual(new Set([FRESH, OTHER, UNNAMED, FOLDER]))
	})

	it('deletes a theme’s primed samples of an old source version, as it does a track', async () => {
		const directory = create_directory(PREFIX)
		const fresh = 'rk800-primed-ba9876543210.f64'

		made(directory, 'rk800-primed-0123456789ab.f64', 45)
		made(directory, fresh, 29)

		expect(await run_board_sound_prune.prune(directory, NOW)).toBe(1)
		expect(readdirSync(directory)).toStrictEqual([fresh])
	})

	it('prunes nothing in a directory that is not there', async () => {
		const missing = path.join(create_directory(PREFIX), 'none')

		expect(await run_board_sound_prune.prune(missing, NOW)).toBe(0)
	})
})
