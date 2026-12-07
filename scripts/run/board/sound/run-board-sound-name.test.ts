import { describe, expect, it } from 'vitest'
import { run_board_sound_name } from './run-board-sound-name'

// A cached sound's name and age, the same on a terminal and in a browser.

const { MAX_AGE_DAYS, digest, file_name_of, is_cache_file, is_stale } = run_board_sound_name
const MS_PER_DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 1)

describe('run_board_sound_name.file_name_of', () => {
	it('names a sound by its name and a 12-character hex digest', () => {
		const name = 'rk800-notice'

		expect(file_name_of(name, [name, '', 48_000], 'abc')).toMatch(
			/^rk800-notice-[\da-f]{12}\.wav$/u,
		)
	})

	it('names the same definition and sources alike, and any change differently', () => {
		const first = file_name_of('row', ['row', '40', 48_000], 'sources')

		expect(file_name_of('row', ['row', '40', 48_000], 'sources')).toBe(first)
		expect(file_name_of('row', ['row', '41', 48_000], 'sources')).not.toBe(first)
		expect(file_name_of('row', ['row', '40', 48_000], 'changed')).not.toBe(first)
	})

	it('ends a theme’s primed samples in `.f64`, with the same digest a WAV would carry', () => {
		const name = 'rk800-primed'
		const wav = file_name_of(name, [name], 'sources')

		expect(file_name_of(name, [name], 'sources', 'f64')).toBe(wav.replace(/\.wav$/u, '.f64'))
	})
})

describe('run_board_sound_name.digest', () => {
	it('is a fixed 12 hex characters for any text', () => {
		for (const text of ['', 'a', 'ε'.repeat(1000)]) expect(digest(text)).toMatch(/^[\da-f]{12}$/u)
	})

	it('tells a thousand near texts apart', () => {
		const digests = new Set(
			Array.from({ length: 1000 }, (_, index) => digest(`row-${String(index)}`)),
		)

		expect(digests.size).toBe(1000)
	})
})

describe('run_board_sound_name.is_cache_file', () => {
	it('takes only the shape a name is given', () => {
		expect(is_cache_file('wopr-notice-0123456789ab.wav')).toBe(true)
		expect(is_cache_file('wopr-notice.wav')).toBe(false)
		expect(is_cache_file('wopr-notice-0123456789ab.wav.tmp')).toBe(false)
		expect(is_cache_file('notes.txt')).toBe(false)
		expect(is_cache_file('../../x-0123456789ab.wav')).toBe(false)
	})

	it('takes a theme’s primed samples, `.f64`, as it takes a WAV', () => {
		expect(is_cache_file('rk800-primed-0123456789ab.f64')).toBe(true)
		expect(is_cache_file('rk800-primed-0123456789ab.f64.tmp')).toBe(false)
		expect(is_cache_file('rk800-primed-0123456789ab.f32')).toBe(false)
	})
})

describe('run_board_sound_name.is_stale', () => {
	it('is stale only once unused for longer than the age', () => {
		expect(is_stale(NOW - (MAX_AGE_DAYS + 1) * MS_PER_DAY, NOW)).toBe(true)
		expect(is_stale(NOW - (MAX_AGE_DAYS - 1) * MS_PER_DAY, NOW)).toBe(false)
		expect(is_stale(NOW, NOW)).toBe(false)
	})
})
