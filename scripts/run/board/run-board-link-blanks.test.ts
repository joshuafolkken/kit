import { describe, expect, it } from 'vitest'
import { run_board_link_blanks } from './run-board-link-blanks'

const OPEN = '\u{1B}]8;;https://example.com\u{7}'
const CLOSE = '\u{1B}]8;;\u{7}'
const { settled } = run_board_link_blanks

describe('run_board_link_blanks.settled', () => {
	it('moves blanks that drawing added at the end of a link past its close', () => {
		expect(settled([OPEN, 'word🦄', CLOSE], [OPEN, 'word  ', CLOSE])).toEqual([
			OPEN,
			'word',
			`${CLOSE}  `,
		])
	})

	it('moves blanks that drawing added at the start of a link before its open', () => {
		expect(settled([OPEN, '🦄word', CLOSE], [OPEN, '  word', CLOSE])).toEqual([
			`  ${OPEN}`,
			'word',
			CLOSE,
		])
	})

	it('keeps the blanks the text had of its own', () => {
		expect(settled([OPEN, ' word ', CLOSE], [OPEN, ' word ', CLOSE])).toEqual([
			OPEN,
			' word ',
			CLOSE,
		])
	})

	it('keeps the blanks outside a link where they are', () => {
		expect(settled(['a🦄', 'b'], ['a  ', 'b'])).toEqual(['a  ', 'b'])
	})
})
