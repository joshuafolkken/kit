import { acceptance_map } from '#scripts/review/acceptance-map'
import { acceptance_map_defer } from '#scripts/review/acceptance-map-defer'
import { describe, expect, it } from 'vitest'
import { issue_watch_diff, type WatchSnapshot } from './issue-watch-diff'

const CRITERION = 'Keep the recorded review'
const OTHER = 'Stale on a reworded criterion'
const BODY = `## 概要\n\nSummary\n\n## 受け入れ条件\n\n- [ ] ${CRITERION}\n- [ ] ${OTHER}\n`
const BODY_AT = '2026-12-08T00:00:00Z'
const TARGET = '#9545'
const baseline = { body: BODY, last_comment_id: 0 }

function snapshot(body: string): WatchSnapshot {
	return { body, is_body_trusted: true, comments: [] }
}

function criterion_id(text: string): string {
	const found = acceptance_map.criteria_of(BODY).find((criterion) => criterion.text === text)

	return found?.id ?? ''
}

function deferred(body: string): string {
	return acceptance_map.defer(body, criterion_id(CRITERION), TARGET)
}

describe('issue_watch_diff — josh issue:defer edits', () => {
	it('ignores the deferral mark on the source issue', () => {
		const current = snapshot(deferred(BODY))

		expect(current.body).toContain(`${CRITERION} → ${TARGET}`)
		expect(issue_watch_diff.unread_diff(baseline, current)).toBeUndefined()
		expect(issue_watch_diff.landed_times(baseline, current, BODY_AT)).toStrictEqual([])
	})

	it('ignores the reference line on the issue the criterion moved to', () => {
		const line = acceptance_map_defer.reference_line(
			'9538',
			criterion_id(CRITERION),
			'measure later',
		)
		const current = snapshot(`${BODY.trimEnd()}\n\n${line}\n`)

		expect(issue_watch_diff.unread_diff(baseline, current)).toBeUndefined()
	})

	it('reports a criterion reworded alongside its deferral', () => {
		const current = snapshot(deferred(BODY).replace(OTHER, () => 'Changed criterion'))
		const diff = issue_watch_diff.unread_diff(baseline, current)

		expect(diff).toContain(`- - [ ] ${OTHER}`)
		expect(diff).toContain('+ - [ ] Changed criterion')
		expect(diff).not.toContain(TARGET)
	})

	it.each([
		['added', `${BODY}- [ ] A new criterion\n`, '+ - [ ] A new criterion'],
		['removed', BODY.replace(`- [ ] ${OTHER}\n`, ''), `- - [ ] ${OTHER}`],
	])('reports a criterion %s', (_kind, body, line) => {
		expect(issue_watch_diff.unread_diff(baseline, snapshot(body))).toContain(line)
	})
})

describe('issue_watch_diff — a deferred criterion that ended in blanks', () => {
	it('ignores the deferral mark that replaced the trailing blanks', () => {
		const padded = BODY.replace(`${CRITERION}\n`, () => `${CRITERION}  \n`)
		const padded_baseline = { body: padded, last_comment_id: 0 }
		const current = snapshot(deferred(padded))

		expect(current.body).toContain(`${CRITERION} → ${TARGET}`)
		expect(issue_watch_diff.unread_diff(padded_baseline, current)).toBeUndefined()
	})
})
