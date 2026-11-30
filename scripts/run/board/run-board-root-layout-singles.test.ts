import { describe, expect, it } from 'vitest'
import { run_board_header } from './run-board-header'
import { run_board_layout, type BoardLayout, type BoardRow } from './run-board-layout'
import { run_board_root_layout } from './run-board-root-layout'
import { run_board_single, type RootRun } from './run-board-single'

// joshuafolkken/kit#9242: a single run in a lane was drawn in `🏠 runs` and again in the lanes section,
// and the header counted its second row.

const SINGLE = 9182
const OTHER = 9100
const EPIC = 9000
const START = 1_000_000
const READ = { titles: new Map(), labels: new Map() }
const NO_LANES = { own: new Map(), earlier: new Map(), unknown: [] }
const STATUS = { state: 'running', started_ms: START, ended_ms: undefined } as const

function row(number: number): BoardRow {
	return { number, title: undefined, kind: undefined, state: 'running', status: STATUS, waits: [] }
}

function run_of(issue: number): RootRun {
	const span = { invocation: `fullrun #${String(issue)}`, started_ms: START, ended_ms: undefined }

	return { command: 'fullrun', issue, events: run_board_single.events_of(span, []) }
}

const ROWS = [row(SINGLE), row(OTHER)]
const LAYOUT: BoardLayout = {
	active: ROWS,
	queued: [
		...ROWS.map((one) => ({ kind: 'row' as const, row: one })),
		{ kind: 'epic', epic: EPIC, title: undefined, rows: [...ROWS] },
		{ kind: 'epic', epic: EPIC + 1, title: undefined, rows: [row(SINGLE)] },
	],
	people: ROWS,
	unreached: ROWS,
	blockers: ROWS,
	earlier: ROWS,
}

type Local = Parameters<typeof run_board_root_layout.layout_of>[1]

function drawn(layout: BoardLayout, local: Partial<Local> = {}): BoardLayout {
	const read = { singles: [run_of(SINGLE)], lane_states: NO_LANES, ...local }

	return run_board_root_layout.layout_of(layout, read, READ)
}

function singles_of(layout: BoardLayout): ReadonlyArray<number> | undefined {
	return layout.singles?.map((single) => single.row.number)
}

describe('run_board_root_layout.layout_of — a single run in a lane', () => {
	it('draws its issue under runs alone (ac-5cf42dca, ac-e3ac258b)', () => {
		const kept = [row(OTHER)]
		const layout = drawn(LAYOUT)

		expect(singles_of(layout)).toStrictEqual([SINGLE])
		expect(layout).toMatchObject({
			active: kept,
			people: kept,
			unreached: kept,
			blockers: kept,
			earlier: kept,
		})
	})

	it('leaves its queued row out, and an epic it leaves empty (ac-5cf42dca, ac-1482b908)', () => {
		expect(drawn(LAYOUT).queued).toStrictEqual([
			{ kind: 'row', row: row(OTHER) },
			{ kind: 'epic', epic: EPIC, title: undefined, rows: [row(OTHER)] },
		])
	})

	it('counts none of it in the header’s ✅, 🔄 and 💤 (ac-a7190496)', () => {
		const others = { ...run_board_layout.EMPTY_LAYOUT, active: [row(OTHER)] }
		const counts = run_board_header.counts_of(drawn({ ...others, active: ROWS }))

		expect(counts).toStrictEqual(run_board_header.counts_of(others))
		expect(counts).toMatchObject({ total: 1, running: 1 })
	})

	it.each([
		['an earlier run’s', { ...NO_LANES, earlier: new Map([[SINGLE, STATUS]]) }],
		['one with no record', { ...NO_LANES, unknown: [String(SINGLE)] }],
	])('draws its runs row where its lane is %s (ac-5cf42dca)', (_name, lane_states) => {
		const layout = drawn(LAYOUT, { lane_states })

		expect(singles_of(layout)).toStrictEqual([SINGLE])
		expect(layout.earlier).toStrictEqual([row(OTHER)])
	})
})

describe('run_board_root_layout.layout_of — rows no drawn single run names', () => {
	it('keeps the board’s own single run, which is not beside the run (ac-5cf42dca)', () => {
		const layout = drawn({ ...LAYOUT, active: [row(OTHER)] }, { singles: [] })

		expect(layout.singles).toBeUndefined()
		expect(layout.active).toStrictEqual([row(OTHER)])
	})

	it('keeps the row of a single run that drew none (ac-5cf42dca)', () => {
		const layout = drawn(LAYOUT, { singles: [{ ...run_of(SINGLE), events: [] }] })

		expect(layout.active).toStrictEqual(ROWS)
	})
})
