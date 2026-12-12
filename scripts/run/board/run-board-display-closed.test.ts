import { describe, expect, it } from 'vitest'
import type { ClosedIssue } from './run-board-closed'
import { run_board_display } from './run-board-display'

const { closed_under } = run_board_display
const ISSUE = 9590
const OPEN_ISSUE = 9591
const NOTED = 'documentation'
const DECISION = 'needs-decision'

function closed_with(labels: ReadonlyArray<string>): ReadonlyMap<number, ClosedIssue> {
	return new Map([
		[ISSUE, { title: 'closed', labels, closed_ms: 1, is_merged: false, is_not_planned: true }],
	])
}

function labels_of(closed: ReadonlyMap<number, ClosedIssue>, issue = ISSUE): ReadonlyArray<string> {
	return closed_under({ titles: new Map(), labels: new Map() }, closed).labels.get(issue) ?? []
}

describe('run_board_display.closed_under stop labels', () => {
	it.each([DECISION, 'needs-human-review', 'Needs-Human-Review'])(
		'drops %s from a closed child so it is not drawn waiting on a person',
		(stop) => {
			expect(labels_of(closed_with([stop, NOTED]))).toEqual([NOTED])
		},
	)

	it('keeps the labels of an open issue the listing holds', () => {
		const known = { titles: new Map(), labels: new Map([[OPEN_ISSUE, [DECISION]]]) }

		expect(closed_under(known, closed_with([NOTED])).labels.get(OPEN_ISSUE)).toEqual([DECISION])
	})
})
