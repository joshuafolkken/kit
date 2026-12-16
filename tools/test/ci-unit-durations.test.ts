import { describe, expect, it } from 'vitest'
import { ci_unit_durations } from './ci-unit-durations'

// `josh test:durations`: the CI unit shards' record, built from the per-file test time CI's logs print.

const ESCAPE = '\u{1B}'
const GREEN = `${ESCAPE}[32m`
const RESET = `${ESCAPE}[39m`
const STAMP = '2026-12-01T00:00:00.0000000Z'
const FIRST = 'scripts/a.test.ts'
const SECOND = 'scripts/b.test.ts'

describe('ci_unit_durations.file_time_of — one log line', () => {
	it('reads a colored line with a vitest project token, in milliseconds', () => {
		const line = `${STAMP}  ${GREEN}✓${RESET} isolated ${FIRST} (5 tests | 1 skipped) 11ms`

		expect(ci_unit_durations.file_time_of(line)).toStrictEqual({ file: FIRST, ms: 11 })
	})

	it('reads a line with no project token and a time in seconds', () => {
		const line = `${STAMP}  ✓ ${SECOND} (1 test) 1.25s`

		expect(ci_unit_durations.file_time_of(line)).toStrictEqual({ file: SECOND, ms: 1250 })
	})

	it('reads no time off a skipped file or an unrelated line', () => {
		expect(ci_unit_durations.file_time_of(`↓ ${FIRST} (3 tests | 3 skipped)`)).toBeUndefined()
		expect(ci_unit_durations.file_time_of(' Test Files  2 passed (2)')).toBeUndefined()
	})
})

describe('ci_unit_durations.parse_logs — one run, every shard', () => {
	it('takes each file from whichever shard log printed it, and adds a file printed twice', () => {
		const shard_one = [`✓ ${FIRST} (2 tests) 10ms`, `✓ pure ${SECOND} (1 test) 3ms`].join('\n')
		const shard_two = `✓ isolated ${SECOND} (1 test) 4ms`

		expect(ci_unit_durations.parse_logs([shard_one, shard_two])).toStrictEqual({
			[FIRST]: 10,
			[SECOND]: 7,
		})
	})
})

describe('ci_unit_durations.median — the middle of the runs', () => {
	it('answers the middle value of an odd count and the mean of the two middles of an even one', () => {
		expect(ci_unit_durations.median([9, 1, 5])).toBe(5)
		expect(ci_unit_durations.median([4, 1, 2, 8])).toBe(3)
	})
})

describe('ci_unit_durations.median_record — the record across runs', () => {
	it('keeps each file at its median over the runs that timed it, whole milliseconds, sorted', () => {
		const record = ci_unit_durations.median_record([
			{ [SECOND]: 10, [FIRST]: 100 },
			{ [SECOND]: 11 },
			{ [SECOND]: 30, [FIRST]: 300 },
		])

		expect(record).toStrictEqual({ [FIRST]: 200, [SECOND]: 11 })
		expect(Object.keys(record)).toStrictEqual([FIRST, SECOND])
	})

	it('rounds a half-way median to a whole millisecond', () => {
		expect(ci_unit_durations.median_record([{ [FIRST]: 1 }, { [FIRST]: 2 }])).toStrictEqual({
			[FIRST]: 2,
		})
	})
})

describe('ci_unit_durations.format_record — the file written', () => {
	it('writes tab-indented JSON with a trailing newline, as the record is kept', () => {
		expect(ci_unit_durations.format_record({ [FIRST]: 3 })).toBe(`{\n\t"${FIRST}": 3\n}\n`)
	})
})
