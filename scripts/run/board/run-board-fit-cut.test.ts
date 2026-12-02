import { describe, expect, it } from 'vitest'
import { run_board_fit_cut } from './run-board-fit-cut'
import type { FrameParts, PlanLine, PlanSection } from './run-board-fit-types'

// The give-way order as a list and what a prefix of it cuts; the frames it leaves are checked through
// `run_board_fit.fit` in `run-board-fit-stages.test.ts`.

const { cut_of, order_of, sections_of } = run_board_fit_cut
const FOUR = [1, 2, 3, 4]

function row(text: string, at_ms: number): PlanLine {
	return { text, row: { stage: 'pending', at_ms } }
}

const SEAT: PlanLine = { text: 'seat', row: { stage: 'running', at_ms: undefined }, is_seat: true }
const LANES: PlanSection = { head: [], lines: [SEAT], key: 'lanes', tail: '1/2' }
const OPEN: PlanSection = { head: [], lines: FOUR.map((at) => row(`row ${String(at)}`, at)) }
const BELOW: PlanSection = { head: [], lines: [] }
const PARTS: FrameParts = {
	above: [],
	plan: [LANES, OPEN],
	notes: { head: [], lines: ['new', 'old'], hidden: 0 },
	below: [BELOW],
	thanks: ['THANKS'],
	legend: [],
	footer: [],
}

describe('run_board_fit_cut.sections_of', () => {
	it('lists the plan’s sections, then those under the notes', () => {
		expect(sections_of(PARTS)).toStrictEqual([LANES, OPEN, BELOW])
	})
})

describe('run_board_fit_cut.order_of', () => {
	const order = order_of(PARTS)

	it('starts with the footer, the legend and the rows above the floor, then the seats', () => {
		expect(order.slice(0, 4)).toStrictEqual(['footer', 'legend', OPEN.lines[0], SEAT])
	})

	it('gives the empty heading way after the seat, before a section’s rows under its floor', () => {
		expect(order[4]).toStrictEqual({ folded: BELOW })
		expect(order.indexOf(OPEN.lines[1] ?? SEAT)).toBeGreaterThan(4)
	})

	it('ends with the headings left and the thanks', () => {
		expect(order.slice(-3)).toStrictEqual(['heads', 'lanes_heads', 'thanks'])
	})
})

describe('run_board_fit_cut.cut_of', () => {
	const order = order_of(PARTS)

	it('cuts nothing for no count', () => {
		const cut = cut_of(order, 0)

		expect([cut.footer, cut.thanks, cut.notes, cut.rows.size, cut.folds.size]).toStrictEqual([
			false,
			false,
			0,
			0,
			0,
		])
	})

	it('cuts every part, note, row and heading for the whole order', () => {
		const cut = cut_of(order, order.length)

		expect([cut.footer, cut.heads, cut.lanes_heads, cut.thanks]).toStrictEqual([
			true,
			true,
			true,
			true,
		])
		expect([cut.notes, cut.rows.size, cut.folds.has(BELOW)]).toStrictEqual([2, 5, true])
	})
})
