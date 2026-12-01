import { describe, expect, it } from 'vitest'
import { run_board_fit_order, type YieldStage } from './run-board-fit-order'

// The issue rows give way by stage, each stage from its oldest; the empty lane seats from the last.

const {
	ROW_FLOOR,
	SETTLED_STAGES,
	above_floor,
	folds_yielding,
	heads_yielding,
	rows_yielding,
	seats_yielding,
	stages_but,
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
