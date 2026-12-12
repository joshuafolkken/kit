import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#5966: other documents link to the round cap heading of prompts/review.md.

const REVIEW = 'prompts/review.md'

describe('review.md headings', () => {
	it('keeps the round cap', () => {
		expect(readFileSync(REVIEW, 'utf8')).toContain('## Review round cap (2 rounds)')
	})
})
