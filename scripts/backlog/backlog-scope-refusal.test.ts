import { auto_ok_fixture, CREATED_LATER } from '#scripts/auto-ok/auto-ok-fixture'
import { epic_report } from '#scripts/epic/epic-report'
import {
	AUTO_OK_LABEL,
	HANDOFF_IMPLEMENTING_LABEL,
	RUN_MANUAL_LABEL,
} from '#scripts/issue/issue-labels'
import { issue_pickup_refusal } from '#scripts/issue/issue-pickup-refusal'
import { expect, it } from 'vitest'
import { backlog_fixture } from './backlog-fixture'
import { backlog_scope } from './backlog-scope'

// joshuafolkken/kit#9234: an issue its label keeps out of the plan is listed with that reason.

const ISSUE = 9234

function reason_of(labels: ReadonlyArray<string>, exclude: ReadonlyArray<number>): unknown {
	const open = [auto_ok_fixture.issue(ISSUE, CREATED_LATER, labels)]
	const result = epic_report.build_result({ runnable: [], time: [], human: [] }, [])
	const scope = { repo: backlog_fixture.REPO, exclude, tracked: new Map<number, number>() }

	return backlog_scope.out_of_scope(open, result, scope)[0]?.reason
}

it.each([RUN_MANUAL_LABEL, HANDOFF_IMPLEMENTING_LABEL])(
	'names %s and the command a person types, whether or not auto-ok is on',
	(label) => {
		const reason = issue_pickup_refusal.reason_of([label], ISSUE)

		expect(reason).toContain(`fullrun #${String(ISSUE)}`)
		expect(reason_of([label], [])).toBe(reason)
		expect(reason_of([AUTO_OK_LABEL, label], [])).toBe(reason)
	},
)

it('still names an exclusion first', () => {
	expect(reason_of([RUN_MANUAL_LABEL], [ISSUE])).toBe(backlog_scope.EXCLUDED_REASON)
})
