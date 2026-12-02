import { describe, expect, it } from 'vitest'
import { run_board_fit_order, type YieldStage } from './run-board-fit-order'

// The issue rows give way by stage, each stage from its oldest; the empty lane seats from the last;
// the folded headings holding no row before the others; the working lanes' rows kept apart.

const {
	LAST_FLOOR,
	ROW_FLOOR,
	SETTLED_STAGES,
	above_count,
	above_floor,
	empties_yielding,
	folds_by_rows,
	folds_yielding,
	heads_yielding,
	rows_yielding,
	seats_yielding,
	stages_but,
	working_lines,
} = run_board_fit_order
const OLDER = 'older done'
const NEWER = 'newer done'

interface Line {
	text: string
	row: { stage: YieldStage; at_ms: number | undefined } | undefined
	is_seat?: boolean
}

function line(text: string, stage: YieldStage, at_ms?: number): Line {
	return { text, row: { stage, at_ms } }
}

function texts(lines: ReadonlyArray<Line>): Array<string> {
	return lines.map((entry) => entry.text)
}

const SEAT_ONE: Line = {
	text: 'seat one',
	row: { stage: 'running', at_ms: undefined },
	is_seat: true,
}
const SEAT_TWO: Line = { ...SEAT_ONE, text: 'seat two' }
const LINES: ReadonlyArray<Line> = [
	line('running', 'running', 1),
	SEAT_ONE,
	line('decision', 'decision', 1),
	line(NEWER, 'finished', 2),
	line(OLDER, 'finished', 1),
	{ text: 'epic', row: undefined },
	line('waiting', 'waiting', 1),
	SEAT_TWO,
]

describe('run_board_fit_order.rows_yielding', () => {
	it('orders the issue rows by stage, the oldest first, leaving out seats and epics', () => {
		expect(texts(rows_yielding(LINES))).toStrictEqual([
			OLDER,
			NEWER,
			'waiting',
			'decision',
			'running',
		])
	})

	it('keeps only the stages it is given', () => {
		expect(texts(rows_yielding(LINES, ['decision']))).toStrictEqual(['decision'])
		expect(texts(rows_yielding(LINES, SETTLED_STAGES))).toStrictEqual([OLDER, NEWER, 'waiting'])
	})
})

describe('run_board_fit_order.stages_but', () => {
	it('leaves out the stages named, the rest in their order', () => {
		expect(stages_but(SETTLED_STAGES)).toStrictEqual(['pending', 'parked', 'decision', 'running'])
		expect(stages_but(['decision'])).not.toContain('decision')
	})
})

describe('run_board_fit_order.heads_yielding', () => {
	it('yields the other headings, then the lanes’, where somebody is thanked', () => {
		expect(heads_yielding(['', 'THANKS'])).toStrictEqual(['heads', 'lanes_heads'])
	})

	it('yields no heading where nobody is thanked', () => {
		expect(heads_yielding([])).toStrictEqual([])
		expect(heads_yielding(undefined)).toStrictEqual([])
	})
})

describe('run_board_fit_order.seats_yielding', () => {
	it('yields the empty lane seats alone, the last drawn first', () => {
		expect(seats_yielding(LINES)).toStrictEqual([SEAT_TWO, SEAT_ONE])
	})
})

describe('run_board_fit_order.above_floor', () => {
	const rows = ['a1', 'b1', 'a2', 'a3', 'b2', 'a4', 'a5']

	it('gives up each section’s rows in their order but its last ROW_FLOOR', () => {
		const sections = [{ lines: ['a1', 'a2', 'a3', 'a4', 'a5'] }, { lines: ['b1', 'b2'] }]

		expect(ROW_FLOOR).toBe(3)
		expect([...above_floor(rows, sections)]).toStrictEqual(['a1', 'a2'])
	})

	it('gives up none of the lanes’ rows, however many', () => {
		const lanes = { key: 'lanes', lines: ['a1', 'a2', 'a3', 'a4', 'a5'] }

		expect(above_floor(rows, [lanes]).size).toBe(0)
	})

	it('gives up nothing from a section of ROW_FLOOR rows or fewer', () => {
		const sections = [{ lines: ['b1', 'b2'] }, { lines: ['a1', 'a2', 'a3'] }]

		expect(above_floor(rows, sections).size).toBe(0)
	})
})

describe('run_board_fit_order.above_count', () => {
	it('counts the rows above the floor, ROW_FLOOR unless one is given', () => {
		expect([above_count(5), above_count(3), above_count(2)]).toStrictEqual([2, 0, 0])
		expect([above_count(5, LAST_FLOOR), above_count(1, LAST_FLOOR)]).toStrictEqual([4, 0])
	})
})

describe('run_board_fit_order.above_floor with a floor', () => {
	it('gives up each section’s rows but its last LAST_FLOOR, a section at a time', () => {
		const rows = ['a1', 'b1', 'a2', 'a3', 'b2']
		const sections = [{ lines: ['a1', 'a2', 'a3'] }, { lines: ['b1', 'b2'] }]

		expect(LAST_FLOOR).toBe(1)
		expect([...above_floor(rows, sections, LAST_FLOOR)]).toStrictEqual(['a1', 'a2', 'b1'])
	})
})

describe('run_board_fit_order.folds_by_rows', () => {
	it('yields the folded parts holding no row first, each kept in its order', () => {
		const [held, empty, uncounted, last_empty] = [
			{ folded_rows: 4 },
			{ folded_rows: 0 },
			{},
			{ folded_rows: 0 },
		]

		expect(folds_by_rows([held, empty, uncounted, last_empty])).toStrictEqual([
			empty,
			last_empty,
			held,
			uncounted,
		])
	})
})

describe('run_board_fit_order.empties_yielding', () => {
	it('yields the open sections drawn with no row or seats alone, from the lowest', () => {
		const [queued, seated, bottom] = [
			{ lines: [] },
			{ key: 'lanes', lines: [SEAT_ONE, SEAT_TWO] },
			{ lines: [] },
		]
		const tailed = { lines: [], tail: '1/3' }
		const folded = { lines: [], is_folded: true }
		const open = { lines: [line('row', 'pending')] }

		expect(empties_yielding([queued, seated, tailed, folded, open, bottom])).toStrictEqual([
			bottom,
			seated,
			queued,
		])
	})
})

describe('run_board_fit_order.working_lines', () => {
	it('keeps the running-stage rows of the lanes’ sections, no seat and no other stage', () => {
		const [running, home] = [line('running', 'running', 1), line('home', 'running', 2)]
		const lanes = { key: 'lanes', lines: [running, line('parked', 'parked'), SEAT_ONE] }
		const runs = { key: 'lanes', lines: [home, line('asked', 'decision')] }
		const other = { lines: [line('other', 'running')] }

		expect([...working_lines([lanes, runs, other])]).toStrictEqual([running, home])
	})
})

describe('run_board_fit_order.folds_yielding', () => {
	it('yields the folded parts from the lowest, the lanes’ and the open ones left out', () => {
		const [top, lanes, open, bottom] = [
			{ is_folded: true, key: 'usage' },
			{ is_folded: true, key: 'lanes' },
			{ is_folded: false, key: 'queued' },
			{ is_folded: true },
		]

		expect(folds_yielding([top, undefined, lanes, open, bottom])).toStrictEqual([bottom, top])
	})
})
