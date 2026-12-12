import { describe, expect, it } from 'vitest'
import { acceptance_defer_mark } from './acceptance-defer-mark'

const LINE = '- [ ] Criterion'
const MARKED_LATER = `${LINE} → #9545 later`

describe('acceptance_defer_mark.strip', () => {
	it.each([
		[`${LINE} → #9545`, LINE],
		[`${LINE} → owner/repo#12`, LINE],
		[MARKED_LATER, MARKED_LATER],
		[LINE, LINE],
	])('reads %s as %s', (line, expected) => {
		expect(acceptance_defer_mark.strip(line)).toBe(expected)
	})
})

describe('acceptance_defer_mark.is_reference', () => {
	it.each([
		['引き継ぎ: #9538 `ac-8ee4aae1` measure later', true],
		['引き継ぎ:#9538', false],
		['- 引き継ぎ: #9538', false],
	])('reads %s as a reference: %s', (line, expected) => {
		expect(acceptance_defer_mark.is_reference(line)).toBe(expected)
	})
})
