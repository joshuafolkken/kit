import { describe, expect, it } from 'vitest'
import { REVIEW_COMMANDS } from './josh-commands-review'

describe('REVIEW_COMMANDS', () => {
	it('carries the usage of `review:brief` on its entry', () => {
		expect(REVIEW_COMMANDS['review:brief']?.usage.examples.length).toBeGreaterThan(0)
	})

	// `review:brief` refuses a tree the scoped checks have not read, so a scratch tree
	// (`review:selfcheck` q10) never runs it as a files-only command.
	it('declares that `review:brief` reads the lane check records', () => {
		expect(REVIEW_COMMANDS['review:brief']?.reference).toContainEqual(['files', 'check-records'])
	})
})
