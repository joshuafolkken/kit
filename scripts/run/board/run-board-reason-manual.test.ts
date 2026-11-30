import type { EpicChild } from '#scripts/epic/epic-graph'
import {
	AUTO_OK_LABEL,
	HANDOFF_IMPLEMENTING_LABEL,
	RUN_LANE_LABEL,
	RUN_MANUAL_LABEL,
} from '#scripts/issue/issue-labels'
import { expect, it } from 'vitest'
import { run_board_labels } from './run-board-labels'
import type { BoardPlan, RowReason } from './run-board-layout'
import { run_board_reason } from './run-board-reason'

// joshuafolkken/kit#9234: a row no pickup takes says why, with the command a person starts it by.

const REPO = 'joshuafolkken/kit'
const ROW = 9234
const BLOCKER = 9230
const { WAIT_ICONS, WAIT_WORDS, WORDS } = run_board_labels

function row(labels: ReadonlyArray<string>): EpicChild {
	return { number: ROW, repo: REPO, state: 'OPEN', labels, blocked_by: [] }
}

function plan_of(child: EpicChild): BoardPlan {
	return {
		waves: { waves: [], unreached: [child] },
		tracked: new Map(),
		context: { repo: REPO, titles: new Map(), open_numbers: new Set([ROW]) },
		labels: new Map([[ROW, child.labels]]),
		withheld: new Set([ROW]),
	}
}

function reason(
	labels: ReadonlyArray<string>,
	waits: ReadonlyArray<string> = [],
): RowReason | undefined {
	const child = row([AUTO_OK_LABEL, RUN_LANE_LABEL, ...labels])
	const read = {
		plan: plan_of(child),
		statuses: new Map(),
		events: [],
		free_lanes: 1,
		is_stopped: false,
		now_ms: 0,
	}

	return run_board_reason.reader(read)(child, waits)
}

it.each([RUN_MANUAL_LABEL, HANDOFF_IMPLEMENTING_LABEL])(
	'names %s and fullrun #N, blocked or not',
	(label) => {
		const expected = {
			icon: WAIT_ICONS.manual,
			tail: expect.stringMatching(new RegExp(`^${label} — .*: fullrun #${String(ROW)}$`, 'u')),
		}

		expect(reason([label])).toStrictEqual(expected)
		expect(reason([label], [String(BLOCKER)])).toStrictEqual(expected)
	},
)

it('says nothing about a row without such a label', () => {
	expect(reason([])).toBeUndefined()
})

it('names 👤 in the legend as not picked up', () => {
	const words = new Map(WAIT_WORDS.map(([icon, word]) => [icon, WORDS[word]]))

	expect(words.get(WAIT_ICONS.manual)).toBe('not picked up')
})
