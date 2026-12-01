import { describe, expect, it } from 'vitest'
import { run_board_earlier_marks } from './run-board-earlier-marks'
import type { BoardRow } from './run-board-layout-types'

const { EARLIER_ICON, earlier_marked, is_live, marks_of } = run_board_earlier_marks
const NOW = Date.UTC(2026, 0, 1)

const EARLIER_ROW: BoardRow = {
	number: 4173,
	title: 'Earlier',
	kind: undefined,
	state: 'running',
	status: { state: 'running', started_ms: NOW, track: ['implement'], phase_ms: NOW },
	waits: [],
	is_earlier: true,
}
const OWN_ROW: BoardRow = { ...EARLIER_ROW, is_earlier: undefined }

// joshuafolkken/kit#7098: 🧳 follows the title, where the phase's icon was hidden behind it.
describe('run_board_earlier_marks.earlier_marked', () => {
	// joshuafolkken/kit#8478: the finish draws no `~`.
	const FINISH = '🎯 09:30'

	it.each([
		[
			['🚦 0″', FINISH],
			['🧳 🚦 0″', FINISH],
		],
		[[''], ['🧳']],
		[[], ['🧳']],
	])('leads an earlier run’s tail %j with 🧳', (tail, marked) => {
		expect(earlier_marked(EARLIER_ROW, tail)).toStrictEqual(marked)
	})

	// joshuafolkken/kit#7994: the blanks of the finish column it draws none of hold 🧳, so its activity
	// starts where every running row's does.
	it('draws 🧳 over the blank finish column, keeping its width', () => {
		expect(earlier_marked(EARLIER_ROW, [' '.repeat(9), '🚦 0″'])).toStrictEqual([
			'🧳       ',
			'🚦 0″',
		])
	})

	it('leaves this run’s own row’s tail as it is', () => {
		expect(earlier_marked(OWN_ROW, ['lint'])).toStrictEqual(['lint'])
	})
})

describe('run_board_earlier_marks.marks_of', () => {
	it('names 🧳 where an earlier run’s lane is drawn', () => {
		expect(marks_of([OWN_ROW, EARLIER_ROW])).toStrictEqual([EARLIER_ICON])
	})

	it('names nothing with only this run’s rows', () => {
		expect(marks_of([OWN_ROW])).toStrictEqual([])
	})
})

describe('run_board_earlier_marks.is_live', () => {
	it('takes a running row as live and a paused one as not', () => {
		const paused: BoardRow = { ...EARLIER_ROW, state: 'paused' }

		expect([is_live(EARLIER_ROW), is_live(paused)]).toStrictEqual([true, false])
	})
})
