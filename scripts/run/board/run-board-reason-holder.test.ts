import type { EpicChild } from '#scripts/epic/epic-graph'
import {
	IN_PROGRESS_LABEL,
	NEEDS_DECISION_LABEL,
	RUN_LANE_LABEL,
} from '#scripts/issue/issue-labels'
import { describe, expect, it } from 'vitest'
import { run_board_labels } from './run-board-labels'
import type { RowReason } from './run-board-layout'
import { run_board_reason, type ReasonRead } from './run-board-reason'
import type { ItemStatus } from './run-board-status'

// joshuafolkken/kit#9245: a failed run leaves only `in-progress` — no lane, no status — yet holds its
// declared paths, so a row sharing one waits on it as `backlog:next` says, unless the holder is parked,
// finished, or the row itself.

const REPO = 'joshuafolkken/kit'
const ROW = 3714
const HOLDER = 3701
const SHARED = 'package.json'
const NOW_MS = Date.parse('2026-11-30T16:00:00.000Z')
const OVERLAP: RowReason = {
	icon: run_board_labels.WAIT_ICONS.path,
	issues: [String(HOLDER)],
	tail: SHARED,
}
const DECLARED = new Map([
	[HOLDER, new Set([SHARED])],
	[ROW, new Set([SHARED])],
])
const STAY = [IN_PROGRESS_LABEL]
const MERGED: ItemStatus = { state: 'merged' }

function child(number: number): EpicChild {
	return { number, repo: REPO, state: 'OPEN', labels: [RUN_LANE_LABEL], blocked_by: [] }
}

// What the row `number` says where `HOLDER` carries `labels` and, if given, `status`.
function reason(number: number, labels: Array<string>, status?: ItemStatus): RowReason | undefined {
	const item = child(number)
	const read: ReasonRead = {
		plan: {
			waves: { waves: [[item]], unreached: [] },
			tracked: new Map(),
			context: { repo: REPO, titles: new Map(), open_numbers: new Set([ROW, HOLDER]) },
			labels: new Map([[HOLDER, labels]]),
			declared: DECLARED,
		},
		statuses: new Map(status === undefined ? [] : [[HOLDER, status]]),
		events: [],
		free_lanes: 1,
		is_stopped: false,
		now_ms: NOW_MS,
	}

	return run_board_reason.reader(read)(item, [])
}

describe('run_board_reason.reader — a stopped holder that keeps only its in-progress label', () => {
	it('names the holder and the path, as backlog:next does', () => {
		expect(reason(ROW, STAY)).toStrictEqual(OVERLAP)
	})

	it('does not name a row as its own holder', () => {
		expect(reason(HOLDER, STAY)).toBeUndefined()
	})

	it('does not weigh a parked holder', () => {
		expect(reason(ROW, [...STAY, NEEDS_DECISION_LABEL])).toBeUndefined()
	})

	it('does not weigh a holder the statuses already read as merged', () => {
		expect(reason(ROW, STAY, MERGED)).toBeUndefined()
	})
})
