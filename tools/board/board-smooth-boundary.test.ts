import { run_board_cells } from '#scripts/run/board/run-board-cells'
import { run_board_cells_ansi } from '#scripts/run/board/run-board-cells-ansi'
import { describe, expect, it } from 'vitest'
import { board_smooth_boundary } from './board-smooth-boundary'

// `josh board:smooth-check`'s boundaries: the screens compared at each tick boundary, each terminal
// started from the base, every write made by the boundary painted.

const { boundaries } = board_smooth_boundary
const HOME_A = '\u{1B}[1;1HA'
const HOME_B = '\u{1B}[1;1HB'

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

		expect(boundaries(on, off, 1)).toStrictEqual([{ at_ms: 50, cells: [] }])
	})
})
