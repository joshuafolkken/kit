import {
	AUTO_OK_LABEL,
	HANDOFF_IMPLEMENTING_LABEL,
	IN_PROGRESS_LABEL,
	RUN_MANUAL_LABEL,
} from '#scripts/issue/issue-labels'
import { describe, expect, it } from 'vitest'
import { epic_classify } from './epic-classify'
import type { EpicChild } from './epic-graph'

// joshuafolkken/kit#9234: the root's `auto-ok` opts in every child, so a child's own label is the
// only thing that can keep it from the pickup.

const REPO = 'joshuafolkken/kit'
const FIRST = 1
const SECOND = 2

function child(
	number: number,
	labels: ReadonlyArray<string>,
	blockers: ReadonlyArray<number> = [],
): EpicChild {
	return {
		number,
		repo: REPO,
		state: 'OPEN',
		labels,
		blocked_by: blockers.map((blocker) => ({ repo: REPO, number: blocker })),
	}
}

function buckets(children: ReadonlyArray<EpicChild>): Record<string, Array<number>> {
	const { runnable, time, human } = epic_classify.classify_children([...children])

	return {
		runnable: runnable.map((entry) => entry.number),
		time: time.map((entry) => entry.number),
		human: human.map((entry) => entry.number),
	}
}

describe('epic_classify.classify_children — a label that refuses the pickup', () => {
	it.each([
		[[RUN_MANUAL_LABEL]],
		[[RUN_MANUAL_LABEL, AUTO_OK_LABEL]],
		[[HANDOFF_IMPLEMENTING_LABEL, AUTO_OK_LABEL]],
	])('waits on a person for %j', (labels) => {
		expect(buckets([child(FIRST, labels)])).toStrictEqual({
			runnable: [],
			time: [],
			human: [FIRST],
		})
	})

	it('makes a dependent wait on the person too', () => {
		const children = [child(FIRST, [RUN_MANUAL_LABEL]), child(SECOND, [AUTO_OK_LABEL], [FIRST])]

		expect(buckets(children)).toStrictEqual({ runnable: [], time: [], human: [FIRST, SECOND] })
	})

	it('waits on time while the run a person started holds it', () => {
		expect(buckets([child(FIRST, [RUN_MANUAL_LABEL, IN_PROGRESS_LABEL])])).toStrictEqual({
			runnable: [],
			time: [FIRST],
			human: [],
		})
	})
})
