import { describe, expect, it, vi } from 'vitest'
import { test_pinned_logic } from './test-pinned-logic'
import { test_related_deferred } from './test-related-deferred'

// joshuafolkken/kit#10077: the count of related test files the cap left to CI, as one line.

const COUNT = 12
const { DEFERRED_MARK, count_of, field_of, note_of, report, stamp_note } = test_related_deferred

describe('test_related_deferred.note_of', () => {
	it('names the count, the cap and the shared mark', () => {
		const note = note_of(COUNT) ?? ''

		expect(note).toContain(String(COUNT))
		expect(note).toContain(String(test_pinned_logic.MAX_TEST_FILES))
		expect(note).toContain(DEFERRED_MARK)
	})

	it.each([0, undefined])('says nothing for %s', (count) => {
		expect(note_of(count)).toBeUndefined()
	})
})

describe('test_related_deferred.count_of', () => {
	it('reads the count back from the note', () => {
		expect(count_of(note_of(COUNT) ?? '')).toBe(COUNT)
	})

	it('reads the deferred count, not the run count, from the selection line', () => {
		const line = `test:related: ${String(test_pinned_logic.MAX_TEST_FILES)} test files run, ${String(COUNT)} ${DEFERRED_MARK}`

		expect(count_of(line)).toBe(COUNT)
	})

	// A since-green run prints its own selection line, then the note of the larger count it vouches for.
	it('reads the last count when the output states two', () => {
		const own = `test:related: 2 ${DEFERRED_MARK}`

		expect(count_of(`${own}\n${note_of(COUNT) ?? ''}\n`)).toBe(COUNT)
	})

	it('finds no count in output without the mark', () => {
		expect(count_of('vitest run passed')).toBeUndefined()
	})
})

describe('test_related_deferred.field_of', () => {
	it('carries a positive count', () => {
		expect(field_of(COUNT)).toEqual({ deferred: COUNT })
	})

	it.each([0, undefined])('adds no field for %s', (count) => {
		expect(field_of(count)).toEqual({})
	})
})

describe('test_related_deferred.stamp_note', () => {
	it('reads the count from the stamp', () => {
		expect(stamp_note({ taken_at: 'now', files: {}, deferred: COUNT })).toBe(note_of(COUNT))
	})

	it('says nothing without a stamp or a count', () => {
		expect(stamp_note(undefined)).toBeUndefined()
		expect(stamp_note({ taken_at: 'now', files: {} })).toBeUndefined()
	})
})

describe('test_related_deferred.report', () => {
	it('prints the note only when something was deferred', () => {
		const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

		report(0)
		report(COUNT)
		const printed = write.mock.calls.map(([chunk]) => String(chunk))

		write.mockRestore()
		expect(printed).toEqual([`${note_of(COUNT) ?? ''}\n`])
	})
})
