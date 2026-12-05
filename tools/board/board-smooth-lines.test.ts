import { describe, expect, it } from 'vitest'
import { board_smooth_lines, type Checked } from './board-smooth-lines'

// `josh board:smooth-check`'s output: a theme × scene's line, its differing cells, the summary and
// whether anything differs, and the run as `--save` keeps it.

const { cell_lines, line_of, record_of, summary } = board_smooth_lines
const FIGURES = { frames: 3, bytes: 10, close: 0, hash: 'on' }
const CELL = {
	row: 2,
	column: 5,
	kind: 'real' as const,
	on: { char: 'a', sgr: '' },
	off: { char: 'b', sgr: '' },
}
const REAL = { real: 1, wash: 0, row_tail: 0 }
const WASHED = { real: 0, wash: 4, row_tail: 0 }
const EQUAL: Checked = {
	key: 'wopr idle',
	on: FIGURES,
	off: { ...FIGURES, frames: 2, hash: 'off' },
	differs: [],
}
const LATE: Checked = {
	...EQUAL,
	key: 'wopr opening',
	differs: [{ at_ms: 350, counts: REAL, cells: [CELL] }],
}
// A run whose boundaries differ only by an accepted wash.
const WASH_ONLY: Checked = {
	...EQUAL,
	key: 'wopr p',
	differs: [
		{ at_ms: 0, counts: WASHED, cells: [{ ...CELL, kind: 'wash' }] },
		{ at_ms: 50, counts: WASHED, cells: [] },
	],
}
const SECONDS = 14

describe('board_smooth_lines.line_of', () => {
	it('prints on/off figures and whether the boundaries differ', () => {
		expect(line_of(EQUAL, undefined)).toContain(
			'frames 3/2 bytes 10/10 close 0/0  boundaries EQUAL',
		)
		expect(line_of(LATE, undefined)).toContain('boundaries DIFFER 1 from 350 ms')
	})

	it('counts a boundary that differs only by an accepted exception as equal, and names it', () => {
		expect(line_of(WASH_ONLY, undefined)).toContain('boundaries EQUAL (accepted: wash 2)')
	})

	it('adds the verdicts against a saved run', () => {
		const saved = record_of([{ ...EQUAL, on: { ...FIGURES, hash: 'old' } }], SECONDS)

		expect(line_of(EQUAL, saved)).toContain('saved: off SAME on DIFF')
	})
})

describe('board_smooth_lines.cell_lines', () => {
	it('lists each differing cell with both contents, marked real or accepted', () => {
		expect(cell_lines(LATE)).toStrictEqual([
			'  350 ms r2 c5 REAL on {"char":"a","sgr":""} off {"char":"b","sgr":""}',
		])
		expect(cell_lines(WASH_ONLY)[0]).toContain('0 ms r2 c5 accepted wash on')
	})
})

describe('board_smooth_lines.summary', () => {
	it('is clean where no boundary differs and smoothness off is the saved run', () => {
		const saved = record_of([EQUAL], SECONDS)

		expect(summary([EQUAL], saved).is_clean).toBe(true)
		expect(summary([EQUAL], saved).lines).toContain('saved: off DIFF: 0 of 1')
	})

	it('is not clean where a boundary differs or smoothness off changed', () => {
		const saved = record_of([{ ...EQUAL, off: { ...FIGURES, hash: 'old' } }], SECONDS)

		expect(summary([LATE], undefined).lines[0]).toBe('boundaries differ: 1 of 1 (wopr opening)')
		expect(summary([LATE], undefined).is_clean).toBe(false)
		expect(summary([EQUAL], saved).is_clean).toBe(false)
	})

	it('is clean where boundaries differ only by an accepted exception, and counts its runs', () => {
		const found = summary([WASH_ONLY, LATE], undefined)

		expect(found.lines[0]).toBe('boundaries differ: 1 of 2 (wopr opening) (accepted: wash 1)')
		expect(summary([WASH_ONLY], undefined).is_clean).toBe(true)
	})

	it('says what it does not measure', () => {
		expect(summary([], undefined).lines.at(-1)).toMatch(/^not measured: CPU/u)
	})
})
