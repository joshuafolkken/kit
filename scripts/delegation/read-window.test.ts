import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { read_window } from './read-window'

// joshuafolkken/kit#9535: the `limit` a hook gives a whole `Read` is the whole lines that fit in the
// budget — at least one, and fewer than the file holds.

const make_directory = temporary_directory('suite')
const WORK_DIRECTORY = make_directory('read-window-')
const BUDGET = 10
const LONG_LINE = 50
const LINES = 6
const subject_counter = { value: 0 }

function subject_file(body: string): string {
	subject_counter.value += 1
	const target = path.join(WORK_DIRECTORY, `subject-${String(subject_counter.value)}.txt`)

	writeFileSync(target, body)

	return target
}

describe('read_window.window_of', () => {
	it('keeps the whole lines that fit in the budget', () => {
		const target = subject_file('abcd\n'.repeat(LINES))

		expect(read_window.window_of(target, BUDGET)).toStrictEqual({ limit: 2, total: LINES })
	})

	it('keeps one line when the first is longer than the budget', () => {
		const target = subject_file(`${'x'.repeat(LONG_LINE)}\nb\n`)

		expect(read_window.window_of(target, BUDGET)).toStrictEqual({ limit: 1, total: 2 })
	})

	it('counts a last line with no newline in the total', () => {
		const target = subject_file('abcd\nabcd\nabcd')

		expect(read_window.window_of(target, BUDGET)).toStrictEqual({ limit: 2, total: 3 })
	})

	it.each([
		['a single line longer than the budget', 'x'.repeat(LONG_LINE)],
		['a file that fits in the budget', 'abcd\n'],
	])('has no window for %s, where a limit leaves nothing out', (_case, body) => {
		expect(read_window.window_of(subject_file(body), BUDGET)).toBeUndefined()
	})

	it('has no window for a file it cannot read', () => {
		const missing = path.join(WORK_DIRECTORY, 'none.txt')

		expect(read_window.window_of(missing, BUDGET)).toBeUndefined()
	})
})

describe('read_window — the narrowed input and its note', () => {
	const window = { limit: 2, total: LINES }

	it('adds the limit and keeps the rest of the input', () => {
		const input = { file_path: '/a.txt', pages: '1' }

		expect(read_window.limited_input(input, window)).toStrictEqual({ ...input, limit: 2 })
	})

	it('says what was left out and the offset that reads on', () => {
		expect(read_window.rest_text(window)).toBe('lines 1–2 of 6; 4 more from `offset: 3`')
	})
})
