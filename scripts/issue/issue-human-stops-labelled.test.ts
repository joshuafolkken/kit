import { describe, expect, it } from 'vitest'
import { issue_human_stops } from './issue-human-stops'
import { issue_human_stops_labelled } from './issue-human-stops-labelled'
import {
	ALREADY_DONE_LABEL,
	NEEDS_DECISION_LABEL,
	NEEDS_HUMAN_MERGE_LABEL,
	NEEDS_HUMAN_REVIEW_LABEL,
} from './issue-labels'

describe('issue_human_stops_labelled', () => {
	it('names the labels that carry a stop waiting on a person', () => {
		expect([...issue_human_stops_labelled.labels()]).toStrictEqual([
			NEEDS_DECISION_LABEL,
			NEEDS_HUMAN_REVIEW_LABEL,
			NEEDS_HUMAN_MERGE_LABEL,
			ALREADY_DONE_LABEL,
		])
	})

	// joshuafolkken/kit#9377: the board reads the labels here, so a labelled stop the registry holds
	// outside this list would not be drawn.
	it('holds every stop of the registry that a label carries', () => {
		const carried = issue_human_stops.human_stops().flatMap((stop) => stop.label ?? [])

		expect(carried).toStrictEqual([...issue_human_stops_labelled.labels()])
	})
})
