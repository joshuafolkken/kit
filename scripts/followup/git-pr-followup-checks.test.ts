import type { PrStateSnapshot } from '#scripts/gh/git-pr-checks-parse'
import { describe, expect, it } from 'vitest'
import { git_pr_followup_checks } from './git-pr-followup-checks'

const SNAPSHOT: PrStateSnapshot = {
	rollup: [],
	merge_state_status: 'CLEAN',
	review_decision: undefined,
}

describe('observe_all', () => {
	it('passes the same snapshot to every observer, started in order', async () => {
		const calls: Array<[string, PrStateSnapshot]> = []
		const observe = git_pr_followup_checks.observe_all(
			async (snapshot) => {
				calls.push(['first', snapshot])
			},
			async (snapshot) => {
				calls.push(['second', snapshot])
			},
		)

		await observe(SNAPSHOT)

		expect(calls).toStrictEqual([
			['first', SNAPSHOT],
			['second', SNAPSHOT],
		])
	})

	it('resolves with no observers', async () => {
		await expect(git_pr_followup_checks.observe_all()(SNAPSHOT)).resolves.toBeUndefined()
	})
})
