import type { EpicChild } from '#scripts/epic/epic-graph'
import {
	AUTO_OK_LABEL,
	HANDOFF_IMPLEMENTING_LABEL,
	RUN_LANE_LABEL,
	RUN_MANUAL_LABEL,
} from '#scripts/issue/issue-labels'
import { expect, it, vi } from 'vitest'
import { run_board_labels } from './run-board-labels'
import type { BoardPlan, RowReason } from './run-board-layout'
import { run_board_reason } from './run-board-reason'
import { run_board_theme_glyphs } from './theme/run-board-theme-glyphs'

// joshuafolkken/kit#9234: a row no pickup takes says why, with the command a person starts it by.

const REPO = 'joshuafolkken/kit'
const OTHER_REPO = 'owner/elsewhere'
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
	repo = REPO,
): RowReason | undefined {
	const child = { ...row([AUTO_OK_LABEL, RUN_LANE_LABEL, ...labels]), repo }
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

// joshuafolkken/kit#9807: a child parked with only a person's work left offers no retry.
it('does not offer run:add --retry for a run:manual park', () => {
	const found = reason([RUN_MANUAL_LABEL])

	expect(found?.icon).toBe(WAIT_ICONS.manual)
	expect(found?.tail).not.toContain('--retry')
})

it('names the repository in the command for a row in another one', () => {
	const found = reason([RUN_MANUAL_LABEL], [], OTHER_REPO)

	expect(found?.tail).toContain(`: fullrun ${OTHER_REPO}#${String(ROW)}`)
})

it('says nothing about a row without such a label', () => {
	expect(reason([])).toBeUndefined()
})

it('names 👤 in the legend as not picked up', () => {
	const words = new Map(WAIT_WORDS.map(([icon, word]) => [icon, WORDS[word]]))

	expect(words.get(WAIT_ICONS.manual)).toBe('not picked up')
})

it('draws 👤 as MN, not as blanks, where the icons are letters', () => {
	vi.stubEnv('FORCE_COLOR', '0')

	expect(run_board_theme_glyphs.textual(WAIT_ICONS.manual)).toBe('MN')
})
