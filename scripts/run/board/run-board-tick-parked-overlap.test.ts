import type { EpicChild } from '#scripts/epic/epic-graph'
import { NEEDS_DECISION_LABEL, RUN_LANE_LABEL } from '#scripts/issue/issue-labels'
import { describe, expect, it } from 'vitest'
import { run_board_fixture } from './run-board-fixture'
import { run_board_labels } from './run-board-labels'
import type { BoardLayout, BoardPlan, RowReason } from './run-board-layout'
import { run_board_tick } from './run-board-tick'

// joshuafolkken/kit#9307: the board reads the open lanes from its local snapshot, so a row sharing a
// path with a parked issue whose lane is still open waits on it.

const { LOCAL, plan_titled } = run_board_fixture
const { FRESH_STATE, layout_for } = run_board_tick
const REPO = 'joshuafolkken/kit'
const ROW = 9320
const PARKED = 9307
const SHARED = 'scripts/backlog/backlog-overlap.ts'
const NOW_MS = Date.parse('2026-12-02T10:00:00.000Z')

function child(number: number): EpicChild {
	return { number, repo: REPO, state: 'OPEN', labels: [RUN_LANE_LABEL], blocked_by: [] }
}

function plan(): BoardPlan {
	const base = plan_titled('Waiting row')

	return {
		...base,
		waves: { waves: [[child(ROW)]], unreached: [] },
		context: { ...base.context, open_numbers: new Set([ROW, PARKED]) },
		labels: new Map([[PARKED, [NEEDS_DECISION_LABEL]]]),
		declared: new Map([
			[PARKED, new Set([SHARED])],
			[ROW, new Set([SHARED])],
		]),
	}
}

function row_reason(layout: BoardLayout): RowReason | undefined {
	const rows = layout.queued.flatMap((entry) => (entry.kind === 'row' ? [entry.row] : entry.rows))

	return rows.find((row) => row.number === ROW)?.reason
}

function reason_with(lanes: ReadonlyArray<string>): RowReason | undefined {
	const local = { ...LOCAL, lanes, free_lanes: 1 }

	return row_reason(layout_for({ ...FRESH_STATE, plan: plan() }, local, NOW_MS))
}

describe('run_board_tick.layout_for — a parked holder with an open lane', () => {
	it('waits the row sharing its path on it while its lane is open', () => {
		expect(reason_with([String(PARKED)])).toStrictEqual({
			icon: run_board_labels.WAIT_ICONS.path,
			issues: [String(PARKED)],
			tail: SHARED,
		})
	})

	it('leaves the row free once its lane is closed', () => {
		expect(reason_with([])?.icon).not.toBe(run_board_labels.WAIT_ICONS.path)
	})
})
