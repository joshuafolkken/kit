import type { EpicChild } from '#scripts/epic/epic-graph'
import {
	IN_PROGRESS_LABEL,
	NEEDS_DECISION_LABEL,
	RUN_LANE_LABEL,
} from '#scripts/issue/issue-labels'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { BoardLayout, BoardPlan, RowReason } from '#scripts/run/board/run-board-layout'
import { describe, expect, it } from 'vitest'
import { run_board_tick } from './run-board-tick'

// joshuafolkken/kit#9307: the board reads the open lanes from its local snapshot, so a row sharing a
// path with a parked issue whose lane is still open waits on it.

const { LOCAL, plan_titled } = run_board_fixture
const { FRESH_STATE, layout_for } = run_board_tick
const REPO = 'joshuafolkken/kit'
const ROW = 9320
const PARKED = 9307
const RUNNING = 9310
const SHARED = 'scripts/backlog/backlog-overlap.ts'
const NOW_MS = Date.parse('2026-12-02T10:00:00.000Z')

function child(number: number): EpicChild {
	return { number, repo: REPO, state: 'OPEN', labels: [RUN_LANE_LABEL], blocked_by: [] }
}

// `running` adds an `in-progress` issue declaring the same path beside the parked one.
function plan(running: ReadonlyArray<number> = []): BoardPlan {
	const base = plan_titled('Waiting row')
	const labelled = running.map((number): [number, Array<string>] => [number, [IN_PROGRESS_LABEL]])
	const declaring = running.map((number): [number, Set<string>] => [number, new Set([SHARED])])

	return {
		...base,
		waves: { waves: [[child(ROW)]], unreached: [] },
		context: { ...base.context, open_numbers: new Set([ROW, PARKED, ...running]) },
		labels: new Map([[PARKED, [NEEDS_DECISION_LABEL]], ...labelled]),
		declared: new Map([[PARKED, new Set([SHARED])], ...declaring, [ROW, new Set([SHARED])]]),
	}
}

function row_reason(layout: BoardLayout): RowReason | undefined {
	const rows = layout.queued.flatMap((entry) => (entry.kind === 'row' ? [entry.row] : entry.rows))

	return rows.find((row) => row.number === ROW)?.reason
}

function reason_with(
	lanes: ReadonlyArray<string>,
	running: ReadonlyArray<number> = [],
): RowReason | undefined {
	const local = { ...LOCAL, lanes, free_lanes: 1 }

	return row_reason(layout_for({ ...FRESH_STATE, plan: plan(running) }, local, NOW_MS))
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

	it('names the running holder where a running and a parked issue declare the path', () => {
		expect(reason_with([String(PARKED), String(RUNNING)], [RUNNING])?.issues).toStrictEqual([
			String(RUNNING),
		])
	})
})
