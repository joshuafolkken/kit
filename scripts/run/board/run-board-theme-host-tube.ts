import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Cell, Grid, ThemeLayout } from './run-board-theme-host-types'

// The picture tube (joshuafolkken/kit#8917), ported from the confirmed theme demo: the board as a
// tube shows it with the picture opened part way from the centre — black outside, the board rows
// squeezed toward the centre row inside, the top and bottom edges glowing while it is not full height.

const { bg, fg } = run_board_theme_host_grid

interface Half {
	w: number
	h: number
}

// How far the picture reaches from the centre: the columns left and right, the rows up and down.
interface Reach {
	left: number
	right: number
	up: number
	down: number
}

const TUBE_BLACK = bg('0;0;0')
const WHITE = fg('255;255;255')
const TUBE_GLOW = `${WHITE}${bg('255;235;230')}`
const SMOOTH = { rise: 3, fall: 2 }
const HALF = 2
const BLACK_CELL: Cell = [' ', TUBE_BLACK]

function eased(share: number): number {
	const clamped = Math.min(1, Math.max(0, share))

	return clamped * clamped * (SMOOTH.rise - SMOOTH.fall * clamped)
}

// A half width or height, both sides alike.
function even(half: Half): Reach {
	return { left: half.w, right: half.w, up: half.h, down: half.h }
}

interface TubeSight {
	board: Grid
	layout: ThemeLayout
	reach: Reach
	glow: string
}

// Whether column `x` is inside the picture's width.
function is_lit_column(sight: TubeSight, x: number): boolean {
	const off = x - Math.floor(sight.layout.w / HALF)

	return off >= -sight.reach.left && off <= sight.reach.right
}

function tube_cell(
	sight: TubeSight,
	from: Array<Cell> | undefined,
	x: number,
	is_edge: boolean,
): Cell {
	if (!is_lit_column(sight, x)) return BLACK_CELL
	if (!from || is_edge) return [' ', sight.glow]

	return from[x] ?? BLACK_CELL
}

// The board row the picture shows `off` rows from its centre row, squeezed into the rows its side
// reaches.
function source_row(rows: number, off: number, side: number): number {
	const center_y = Math.floor(rows / HALF)
	const squeezed = side > 0 ? (off * (rows / HALF)) / side : 0

	return Math.min(rows - 1, Math.max(0, Math.round(center_y + squeezed)))
}

// Row `y` as the tube shows it: black outside the picture; inside, the board row squeezed toward
// the centre row lands here, its top and bottom edges glowing while the picture is not full height.
function tube_row(sight: TubeSight, y: number): Array<Cell> {
	const { h: rows, w: columns } = sight.layout
	const off = y - Math.floor(rows / HALF)
	const { up, down } = sight.reach
	const side = off < 0 ? up : down

	if (Math.abs(off) > side) return Array.from({ length: columns }, () => BLACK_CELL)
	const from = up + down > 0 ? sight.board[source_row(rows, off, side)] : undefined
	const is_edge = side < Math.ceil(rows / HALF) && Math.abs(off) === side

	return Array.from({ length: columns }, (_, x) => tube_cell(sight, from, x, is_edge))
}

// The grid as the tube shows it with the picture `half.w` cells either side of the centre and
// `half.h` rows above and below it.
function tube_picture(grid: Grid, layout: ThemeLayout, half: Half, glow = TUBE_GLOW): void {
	const sight = { board: [...grid], layout, reach: even(half), glow }

	for (let y = 0; y < layout.h; y++) grid[y] = tube_row(sight, y)
}

const run_board_theme_host_tube = { TUBE_GLOW, eased, tube_picture }

export { run_board_theme_host_tube }
