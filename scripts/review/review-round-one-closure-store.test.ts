import { writeFileSync } from 'node:fs'
import { observation_ledger_home } from '#scripts/observations/observation-ledger-home'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { review_record_store_fixture } from './review-record-store-fixture'
import { review_round_one_closure } from './review-round-one-closure'

// joshuafolkken/kit#9509: round 1's unanswered findings are read from the review record store, not
// the observation ledger.

const ISSUE = 9509
const OPEN_MEDIUM = `- rf:bug-risks | medium | a.ts:3 | 2026-12-08 | #${String(ISSUE)}`
const make_directory = temporary_directory('suite')

afterEach(() => {
	vi.restoreAllMocks()
})

describe('review_round_one_closure.has_unanswered', () => {
	it('holds for an open Medium in the store', async () => {
		const root = review_record_store_fixture.recorded_root(
			make_directory('closure-store-'),
			ISSUE,
			OPEN_MEDIUM,
		)

		expect(await review_round_one_closure.has_unanswered(ISSUE, root)).toBe(true)
	})

	it('ignores an open Medium left in the ledger', async () => {
		const root = review_record_store_fixture.kept_root(make_directory('closure-ledger-'))

		writeFileSync(observation_ledger_home.issue_path(ISSUE, root), OPEN_MEDIUM, 'utf8')

		expect(await review_round_one_closure.has_unanswered(ISSUE, root)).toBe(false)
	})
})
