import { describe, expect, it } from 'vitest'
import { read_unwrapped } from './ai-document-fixture'

// joshuafolkken/kit#4176: a run asked for confirmation before commenting `@dependabot rebase` on its own
// repository's PR, calling it an "external write". `upstream-interrupt.md` now states that writes to
// first-party Issues and PRs need no confirmation and reserves the term for third-party writes, while
// third-party writes stay Tier C.

const UPSTREAM = 'prompts/collaboration-workflow/upstream-interrupt.md'
const FIRST_PARTY_HEADING = '### first-party の Issue・PR への書き込みは確認不要'
const THIRD_PARTY_HEADING = '### 第三者リポジトリへの書き込みは Tier C（明示指示が必要）'

describe(`${UPSTREAM} — first-party writes need no confirmation`, () => {
	const content = read_unwrapped(UPSTREAM)

	it('carries the first-party section before the third-party one', () => {
		expect(content.indexOf(FIRST_PARTY_HEADING)).toBeGreaterThan(-1)
		expect(content.indexOf(FIRST_PARTY_HEADING)).toBeLessThan(content.indexOf(THIRD_PARTY_HEADING))
	})
})
