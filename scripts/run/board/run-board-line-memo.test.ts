import { describe, expect, it } from 'vitest'
import { run_board_line_memo } from './run-board-line-memo'

// joshuafolkken/kit#9377: the theme's line memo keeps the least-recently-used rule it had.

const { line_memo } = run_board_line_memo
const LIMIT = 3

function filled(lines: ReadonlyArray<string>): ReturnType<typeof line_memo> {
	const memo = line_memo(LIMIT)

	for (const line of lines) memo.set(line, `drawn ${line}`)

	return memo
}

describe('run_board_line_memo.line_memo', () => {
	it('answers a line set before and nothing for one never set', () => {
		const memo = filled(['a'])

		expect(memo.get('a')).toBe('drawn a')
		expect(memo.get('b')).toBeUndefined()
	})

	it('drops the line used longest ago once past its limit', () => {
		const memo = filled(['a', 'b', 'c', 'd'])

		expect(memo.size()).toBe(LIMIT)
		expect(memo.get('a')).toBeUndefined()
		expect(memo.get('b')).toBe('drawn b')
	})

	it('counts a read as a use, so the line read stays', () => {
		const memo = filled(['a', 'b', 'c'])

		memo.get('a')
		memo.set('d', 'drawn d')

		expect(memo.get('a')).toBe('drawn a')
		expect(memo.get('b')).toBeUndefined()
	})

	it('counts a write of a held line as a use, and keeps its new text without growing', () => {
		const memo = filled(['a', 'b', 'c'])

		memo.set('a', 'again')
		memo.set('d', 'drawn d')

		expect(memo.size()).toBe(LIMIT)
		expect(memo.get('a')).toBe('again')
		expect(memo.get('b')).toBeUndefined()
	})

	it('holds nothing once cleared', () => {
		const memo = filled(['a', 'b'])

		memo.clear()

		expect(memo.size()).toBe(0)
		expect(memo.get('a')).toBeUndefined()
	})
})
