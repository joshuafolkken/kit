import { describe, expect, it } from 'vitest'
import { run_board_layout_rows } from './run-board-layout-rows'
import type { BoardLayout, BoardRow } from './run-board-layout-types'
import type { ItemState } from './run-board-status'

const { EMPTY_LAYOUT } = run_board_layout_rows

function row(number: number, state: ItemState = 'waiting'): BoardRow {
	return {
		number,
		title: `#${String(number)}`,
		kind: undefined,
		state,
		status: undefined,
		waits: [],
	}
}

const RUNNING = row(1, 'running')
const MERGED = row(2, 'merged')
const ASKED = row(3, 'human')
const PARKED = row(4, 'parked')
const QUEUED = row(5)
const CHILD = row(6)
const PERSON = row(7)
const UNREACHED = row(8)
const BLOCKER = row(9)
const EARLIER = { ...row(10, 'running'), is_earlier: true }
const SINGLE = row(11, 'running')
const LAYOUT: BoardLayout = {
	active: [RUNNING, MERGED, ASKED, PARKED],
	queued: [
		{ kind: 'row', row: QUEUED },
		{ kind: 'epic', epic: 12, title: 'Epic', rows: [CHILD] },
	],
	people: [PERSON],
	unreached: [UNREACHED],
	blockers: [BLOCKER],
	earlier: [EARLIER],
	singles: [{ name: 'fullrun', row: SINGLE }],
}

function numbers(rows: ReadonlyArray<BoardRow>): Array<number> {
	return rows.map((item) => item.number)
}

describe('run_board_layout_rows — the rows the frame reads', () => {
	it('takes the queued rows with an epic’s children among them', () => {
		expect(numbers(run_board_layout_rows.queued_rows(LAYOUT))).toStrictEqual([5, 6])
	})

	it('counts the active, queued, people and unreached rows, nothing beside the run', () => {
		expect(numbers(run_board_layout_rows.rows_of(LAYOUT))).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8])
	})

	it('draws the single runs first and the blockers and earlier lanes last', () => {
		const drawn = numbers(run_board_layout_rows.drawn_rows(LAYOUT))

		expect(drawn).toStrictEqual([11, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
	})

	it('takes no row of an empty layout', () => {
		expect(run_board_layout_rows.drawn_rows(EMPTY_LAYOUT)).toStrictEqual([])
		expect(run_board_layout_rows.single_rows(EMPTY_LAYOUT)).toStrictEqual([])
	})
})

describe('run_board_layout_rows — the sections', () => {
	it('takes the asked children, the stopped ones, then the blockers as a person’s', () => {
		expect(numbers(run_board_layout_rows.people_of(LAYOUT))).toStrictEqual([3, 7, 9])
	})

	it('draws on the lanes neither the finished rows nor a person’s', () => {
		expect(numbers(run_board_layout_rows.lanes_drawn(LAYOUT))).toStrictEqual([11, 1, 4, 10])
	})

	it('keeps on the lanes every own row `apart` does not name', () => {
		expect(numbers(run_board_layout_rows.lane_rows(LAYOUT, [RUNNING]))).toStrictEqual([
			11, 2, 3, 4, 10,
		])
	})

	it('lists the parks whose row draws no reason of its own', () => {
		const reasoned = { ...PARKED, number: 13, reason: { tail: 'parked: failing gate' } }
		const layout = { ...LAYOUT, active: [PARKED, reasoned] }

		expect([...run_board_layout_rows.listed_parks(layout)]).toStrictEqual([4])
	})
})
