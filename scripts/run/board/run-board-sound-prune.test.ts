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

// A file in `directory` last touched `age_days` before `NOW`.
function made(directory: string, name: string, age_days: number): void {
	const file = path.join(directory, name)
	const at = new Date(NOW - age_days * MS_PER_DAY)

	writeFileSync(file, 'x')
	utimesSync(file, at, at)
}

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
