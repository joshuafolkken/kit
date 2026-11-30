import type { EpicChild } from '#scripts/epic/epic-graph'
import { git_gh_issue_read } from '#scripts/gh/git-gh-issue-read'
import { TRANSPORT_ENV_VAR } from '#scripts/gh/git-gh-transport'
import {
	AUTO_OK_LABEL,
	NEEDS_DECISION_LABEL,
	RUN_LANE_LABEL,
	RUN_MANUAL_LABEL,
} from '#scripts/issue/issue-labels'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_decision_read } from './run-board-decision-read'
import { run_board_layout, type BoardPlan } from './run-board-layout'

// joshuafolkken/kit#9234: an issue a person starts asks for no decision, so neither its own row nor
// the rows it blocks put it in the 🙋 section.

const REPO = 'joshuafolkken/kit'
const WAITING = 6108
const MANUAL = 6113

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
		blocked_by: blockers.map((blocker) => ({ repo: REPO, number: blocker, state: 'OPEN' })),
	}
}

function plan_of(children: Array<EpicChild>): BoardPlan {
	const numbers = children.map((node) => node.number)

	return {
		waves: { waves: [], unreached: children },
		tracked: new Map(),
		context: { repo: REPO, titles: new Map(), open_numbers: new Set([WAITING, MANUAL]) },
		labels: new Map(children.map((node) => [node.number, node.labels])),
		withheld: new Set(numbers),
	}
}

function view_as(labels: ReadonlyArray<string>): void {
	vi.spyOn(git_gh_issue_read, 'issue_view_json').mockResolvedValue(
		JSON.stringify({
			number: MANUAL,
			title: 'Started by a person',
			state: 'OPEN',
			body: '',
			labels: labels.map((name) => ({ name })),
		}),
	)
}

const WAITING_ROW = child(WAITING, [AUTO_OK_LABEL, RUN_LANE_LABEL], [MANUAL])
const MANUAL_ROW = child(MANUAL, [AUTO_OK_LABEL, RUN_MANUAL_LABEL])

beforeEach(() => {
	vi.stubEnv(TRANSPORT_ENV_VAR, 'rest')
	vi.spyOn(git_gh_issue_read, 'issue_list_comments').mockResolvedValue('[]')
	view_as(MANUAL_ROW.labels)
})

describe('run_board_decision_read — a run:manual issue', () => {
	it.each([
		['inside the run', [WAITING_ROW, MANUAL_ROW]],
		['outside the run', [WAITING_ROW]],
		['blocking nothing', [MANUAL_ROW]],
	])('is no decision row %s', async (_where, children) => {
		const plan = await run_board_decision_read.with_decisions(plan_of(children))

		expect(plan?.decision_blockers ?? []).toStrictEqual([])
		expect(run_board_layout.layout_of(plan ?? plan_of([]), new Map()).people).toStrictEqual([])
	})

	it('still shows the decision another label on it asks for', async () => {
		view_as([RUN_MANUAL_LABEL, NEEDS_DECISION_LABEL])
		const plan = await run_board_decision_read.with_decisions(plan_of([WAITING_ROW]))

		expect(plan?.decision_blockers).toMatchObject([{ number: MANUAL, need: 'decide' }])
	})
})
