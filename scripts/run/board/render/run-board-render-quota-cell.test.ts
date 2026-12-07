import { stripVTControlCharacters } from 'node:util'
import { run_board_fit } from '#scripts/run/board/run-board-fit'
import { describe, expect, it } from 'vitest'
import { run_board_render_quota_cell, type Cell } from './run-board-render-quota-cell'

const { cell_text, row_text, short_row_text } = run_board_render_quota_cell
const CELL_WIDTH = 47
// Two gauge-less cells: 26 columns, a space, then 25 (joshuafolkken/kit#8695).
const SHORT_ROW_WIDTH = 52
const HALF_BAR = '■■■■■■■■■■┊─────────'
const CELL: Cell = { label: '7d', used_percent: 50, pace: 0.5, count: '≈412', reset: 'Sat 10:00' }

function plain_of(cell: Partial<Cell>): string {
	return stripVTControlCharacters(cell_text({ ...CELL, ...cell }))
}

describe('run_board_render_quota_cell.cell_text', () => {
	it('draws the label, percent, bar, count and reset time in that order, without ↻', () => {
		expect(plain_of({})).toBe(`    7d  50% ${HALF_BAR} ≈412 Sat 10:00`)
	})

	it('right-aligns the label, the count and the reset time in their columns', () => {
		const cell = plain_of({ label: 'REST', count: '≈52', reset: '13:59' })

		expect(cell).toBe(`  REST  50% ${HALF_BAR}  ≈52     13:59`)
		expect(run_board_fit.width_of(cell)).toBe(CELL_WIDTH)
	})

	it('fits ▶ and its space in the label column, ending a marked label where an unmarked one ends', () => {
		expect(plain_of({ label: '▶ REST' })).toBe(`▶ REST  50% ${HALF_BAR} ≈412 Sat 10:00`)
	})

	it('keeps REST in the 7d column whether it is drawn with ▶ or without', () => {
		const marked = plain_of({ label: '▶ REST' })
		const bare = plain_of({ label: 'REST' })

		expect(marked.indexOf('REST')).toBe(bare.indexOf('REST'))
		expect(bare.indexOf('REST') + 'REST'.length).toBe(plain_of({}).indexOf('7d') + '7d'.length)
		expect(run_board_fit.width_of(marked)).toBe(CELL_WIDTH)
	})

	it('keeps the count and reset columns blank where neither is told', () => {
		const cell = plain_of({ count: '', reset: '' })

		expect(cell).toBe(`    7d  50% ${HALF_BAR}${' '.repeat(15)}`)
		expect(run_board_fit.width_of(cell)).toBe(CELL_WIDTH)
	})

	it('pushes the rest of the cell right by what a wide label or count overflows', () => {
		const cell = plain_of({ label: '▶ GraphQL', count: '15000' })

		expect(cell).toMatch(/^▶ GraphQL {2}50% \S{20} 15000 Sat 10:00$/u)
	})
})

describe('run_board_render_quota_cell.row_text', () => {
	it('sets the cells two spaces apart and drops the trailing blank of an empty reset', () => {
		const row = stripVTControlCharacters(row_text([CELL, { ...CELL, label: 'GraphQL', reset: '' }]))

		expect(row).toBe(`    7d  50% ${HALF_BAR} ≈412 Sat 10:00  GraphQL  50% ${HALF_BAR} ≈412`)
	})
})

// joshuafolkken/kit#8695: the gauge-less cells a row under a lamp panel draws.
describe('run_board_render_quota_cell.short_row_text', () => {
	it('drops the bar and ┊, keeping the label, percent, count and reset in their columns', () => {
		const row = stripVTControlCharacters(short_row_text([{ ...CELL, label: '5h' }, CELL]))

		expect(row).toBe('    5h  50% ≈412 Sat 10:00    7d  50% ≈412 Sat 10:00')
		expect(run_board_fit.width_of(row)).toBe(SHORT_ROW_WIDTH)
	})

	it('fits `▶ GQL` in the later cells’ label column, ending where a bare label ends', () => {
		const marked = short_row_text([CELL, { ...CELL, label: '▶ GQL' }])

		expect(stripVTControlCharacters(marked)).toContain('Sat 10:00 ▶ GQL  50%')
		expect(run_board_fit.width_of(marked)).toBe(SHORT_ROW_WIDTH)
	})
})
