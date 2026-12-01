import { describe, expect, it } from 'vitest'
import { followup_completed } from './followup-completed'

const { COMPLETED_LINE } = followup_completed

describe('followup_completed.is_completed', () => {
	it('finds the completion line among the others', () => {
		expect(followup_completed.is_completed(`first\n${COMPLETED_LINE}\nlast`)).toBe(true)
	})

	it.each([
		['no output', undefined],
		['other output', 'Human merge required'],
		['the line inside another one', `quoted: ${COMPLETED_LINE}`],
	])('answers false for %s', (_label, out) => {
		expect(followup_completed.is_completed(out)).toBe(false)
	})
})
