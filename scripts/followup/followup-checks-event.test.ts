import {
	parse_pr_state_snapshot,
	type PrStateSnapshot,
	type RollupCheck,
} from '#scripts/gh/git-pr-checks-parse'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { followup_checks_event } from './followup-checks-event'

// joshuafolkken/kit#3770: followup's check wait writes the CI counts to the run's
// stream, once per change, so `run:board` draws a followup row without asking GitHub.

const PR_URL = 'https://github.com/joshuafolkken/kit/pull/3765'
const ISSUE = '3754'
const EXTRA_RUNNING: RollupCheck = { name: 'build', status: 'pending' }
const EXTRA_PASSING: RollupCheck = { name: 'build', status: 'pass' }

function snapshot(...rollup: Array<RollupCheck>): PrStateSnapshot {
	return { rollup, merge_state_status: undefined, review_decision: undefined }
}

const CI: Array<RollupCheck> = [
	{ name: 'lint', status: 'pass' },
	{ name: 'test', status: 'pass' },
	{ name: 'e2e', status: 'pending' },
	{ name: 'SonarQube', status: 'fail' },
]

afterEach(() => {
	vi.restoreAllMocks()
})

describe('followup_checks_event.summary_of', () => {
	it('counts every check of the rollup by how it stands', () => {
		expect(followup_checks_event.summary_of(snapshot(...CI, EXTRA_RUNNING), 1)).toStrictEqual({
			pr: 1,
			pass: 2,
			pending: 2,
			fail: 1,
		})
	})

	// joshuafolkken/kit#4351: a running REST check run carries `conclusion: null`, which once failed the
	// whole snapshot's parse, so every poll read `pass 0 pending 0` until the last check completed.
	it('counts the checks of a parsed REST snapshot with a run still in progress', () => {
		const passing = '{"name":"Checks","status":"completed","conclusion":"success"}'
		const running = '{"name":"CodeQL","status":"in_progress","conclusion":null}'
		const parsed = parse_pr_state_snapshot(`{"statusCheckRollup":[${passing},${running}]}`)

		expect(followup_checks_event.summary_of(parsed, 1)).toMatchObject({ pass: 1, pending: 1 })
	})
})

describe('followup_checks_event.observer_of', () => {
	it('writes a line on the first poll and again only when the checks change', async () => {
		const emit = vi.spyOn(run_event_stream_emit, 'emit').mockResolvedValue()
		const observe = followup_checks_event.observer_of(ISSUE, PR_URL)

		await observe(snapshot(...CI))
		await observe(snapshot(...CI))
		await observe(snapshot(...CI, EXTRA_PASSING))

		expect(emit.mock.calls).toStrictEqual([
			['pr-checks', '#3754 PR 3765 pass 2 pending 1 fail 1'],
			['pr-checks', '#3754 PR 3765 pass 3 pending 1 fail 1'],
		])
	})

	it('writes nothing where the issue or the pull request is unknown', async () => {
		const emit = vi.spyOn(run_event_stream_emit, 'emit').mockResolvedValue()

		await followup_checks_event.observer_of(undefined, PR_URL)(snapshot(...CI))
		await followup_checks_event.observer_of(ISSUE, undefined)(snapshot(...CI))

		expect(emit).not.toHaveBeenCalled()
	})
})
