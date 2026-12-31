import { run_board_cells } from '#scripts/run/board/run-board-cells'
import { run_board_cells_ansi } from '#scripts/run/board/run-board-cells-ansi'
import { describe, expect, it } from 'vitest'
import { board_smooth_boundary } from './board-smooth-boundary'

const ESC = '\u{1B}'

// `josh board:smooth-check`'s boundaries: the screens compared at each tick boundary, each terminal
// started from the base, every write made by the boundary painted.

const HOME_A = `${ESC}[1;1HA`
const HOME_B = `${ESC}[1;1HB`
const LOOK = { scene: 'idle' as const, is_cells: false }

// The first cell, a red `A` on the background 'r;g;b' `bg`.
function red_on(bg: string): string {
	return `${ESC}[1;1H${ESC}[38;2;255;0;0m${ESC}[48;2;${bg}mA`
}

function boundaries(
	on: Parameters<typeof board_smooth_boundary.boundaries>[0],
	off: Parameters<typeof board_smooth_boundary.boundaries>[1],
	seconds: number,
	is_cells = false,
): ReturnType<typeof board_smooth_boundary.boundaries> {
	return board_smooth_boundary.boundaries(on, off, seconds, { ...LOOK, is_cells })
}

// A one-row base reading `xyz`.
function base_of(): ReturnType<typeof run_board_cells.cells_of> {
	const base = run_board_cells.cells_of({ rows: 1, columns: 3 })

	run_board_cells_ansi.paint(base, 'xyz')

	return base
}

describe('board_smooth_boundary.boundaries', () => {
	it('finds none where both screens agree at every boundary', () => {
		const base = base_of()
		const on = {
			base,
			writes: [
				{ at_ms: 10, raw: HOME_B },
				{ at_ms: 40, raw: HOME_A },
			],
		}
		const off = { base, writes: [{ at_ms: 50, raw: HOME_A }] }

		expect(boundaries(on, off, 1)).toStrictEqual([])
	})

	it('lists a boundary where a frame is late, with the cells and both contents', () => {
		const base = base_of()
		const on = { base, writes: [{ at_ms: 60, raw: HOME_A }] }
		const off = { base, writes: [{ at_ms: 50, raw: HOME_A }] }
		const [found, ...rest] = boundaries(on, off, 1, true)

		expect(rest).toStrictEqual([])
		expect(found?.at_ms).toBe(50)
		expect(found?.cells).toMatchObject([
			{ row: 1, column: 1, on: { char: 'x' }, off: { char: 'A' } },
		])
	})

	it('starts each terminal from the base, so unwritten cells agree', () => {
		const base = base_of()
		const on = { base, writes: [] }
		const off = { base, writes: [] }

		expect(boundaries(on, off, 1)).toStrictEqual([])
	})
})

describe('board_smooth_boundary.boundaries — its cells', () => {
	it('lists a boundary without its cells unless asked, so a run holds none it does not show', () => {
		const base = base_of()
		const on = { base, writes: [{ at_ms: 60, raw: HOME_A }] }
		const off = { base, writes: [{ at_ms: 50, raw: HOME_A }] }

		expect(boundaries(on, off, 1)).toStrictEqual([
			{ at_ms: 50, counts: { real: 1, wash: 0, row_tail: 0 }, cells: [] },
		])
	})
})

describe('board_smooth_boundary.boundaries — accepted exceptions', () => {
	it('accepts a background a wash rounding apart, and not one further', () => {
		const base = base_of()
		const off = { base, writes: [{ at_ms: 0, raw: red_on('6;6;6') }] }
		const near = { base, writes: [{ at_ms: 0, raw: red_on('9;4;8') }] }
		const far = { base, writes: [{ at_ms: 0, raw: red_on('18;6;6') }] }

		expect(boundaries(near, off, 1, true)[0]?.cells[0]?.kind).toBe('wash')
		expect(boundaries(far, off, 1)[0]?.counts).toStrictEqual({ real: 1, wash: 0, row_tail: 0 })
	})
})
