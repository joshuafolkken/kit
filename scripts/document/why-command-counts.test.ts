import { describe, expect, it } from 'vitest'
import { read_document } from './ai-document-fixture'

// The catalog is where the commands are counted (#5644).
const WHY = 'docs/why.md'

describe(WHY, () => {
	it('points at the catalog for the command list', () => {
		expect(read_document(WHY)).toContain('(josh-command-catalog.md)')
	})

	it('has a single H1 heading', () => {
		const headings = read_document(WHY)
			.split('\n')
			.filter((line) => line.startsWith('# '))

		expect(headings).toStrictEqual(['# Why kit exists'])
	})
})
