import { describe, expect, it } from 'vitest'
import { run_board_fit_order, type YieldStage } from './run-board-fit-order'

// The issue rows give way by stage, each stage from its oldest; the empty lane seats from the last.

const { SETTLED_STAGES, heads_yielding, rows_yielding, seats_yielding, stages_but } =
	run_board_fit_order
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
