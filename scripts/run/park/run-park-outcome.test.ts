import { issue_outcome } from '#scripts/issue/issue-outcome'
import { describe, expect, it } from 'vitest'
import { run_park_outcome } from './run-park-outcome'

const RELAUNCH = 'pnpm josh lane:launch 9330'
const PARENT_RELAUNCH = '親（lane:launch 9330）'
const PARAPHRASE = 'parent: relaunch'

function park_of(permission: string, summary: string): string {
	const body = [
		'## Which lane runs next?',
		'### 選択肢',
		'1. Relaunch the lane',
		'   - 層: A',
		`   - 必要な権限: ${permission}`,
		'### 推奨',
		'1 the lane moves',
	].join('\n')

	return issue_outcome.body_of({ body, summary })
}

// joshuafolkken/kit#9361: a park handing the parent an action named a paraphrase as its outcome, not
// the command the parent runs.
describe('run_park_outcome.problem_of', () => {
	it('refuses a parent-action outcome that is not the named command (ac-54ffaabb)', () => {
		expect(run_park_outcome.problem_of(park_of(PARENT_RELAUNCH, PARAPHRASE))).toContain(
			`--outcome is the command the parent runs: "pnpm josh lane:launch …"`,
		)
	})

	it.each([
		[PARENT_RELAUNCH, RELAUNCH],
		['なし', PARAPHRASE],
		['親（issue:close 9330）', 'pnpm josh backlog:triage --adopt 9330 1'],
	])('accepts %j with outcome %j (ac-54ffaabb)', (permission, summary) => {
		expect(run_park_outcome.problem_of(park_of(permission, summary))).toBeUndefined()
	})
})
