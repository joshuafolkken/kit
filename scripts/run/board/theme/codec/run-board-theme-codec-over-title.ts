import { run_board_theme_host_fonts } from '#scripts/run/board/theme/host/run-board-theme-host-fonts'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'

// The game over's title lettering, in the board's own letters, never the game logo's typeface. The
// default draws five-row block letters of our own as outlines in box-drawing lines (the logo's
// letters are outlined, l-IY1zkMbXM 75.80 s); `JOSH_BOARD_CODEC_TITLE=block5` fills those letters
// solid, `=block` keeps the board's three-row banner letters.

const { banner, banner_width } = run_board_theme_host_fonts
const { code_points } = run_board_theme_host_grid

type Look = 'outline' | 'block5' | 'block'
type Pixel = readonly [number, number]

interface Lettering {
	lines: ReadonlyArray<string>
	w: number
}

const TITLE_ENV = 'JOSH_BOARD_CODEC_TITLE'
const LOOKS: ReadonlyArray<Look> = ['outline', 'block5', 'block']
const LIT = '#'
const FILL = '█'
// A letter pixel is this many cells wide where the grid has room: a cell is about twice as tall as
// it is wide.
const WIDE = 2
const GAP = '.'
const BANNER_ROWS = 3
// The bits of a box-drawing corner's arms: up, down, left, right.
const ARM = { up: 1, down: 2, left: 4, right: 8 }
// The box-drawing character for each set of arms, indexed by their bits.
const BOX = ' ╵╷│╴┘┐┤╶└┌├─┴┬┼'

// Our own five-row letters: square block shapes, no diagonal-only joins so their outlines stay closed.
const MASKS: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
	['G', ['####', '#...', '#.##', '#..#', '####']],
	['A', ['####', '#..#', '####', '#..#', '#..#']],
	['M', ['#####', '#.#.#', '#.#.#', '#...#', '#...#']],
	['E', ['####', '#...', '###.', '#...', '####']],
	['O', ['####', '#..#', '#..#', '#..#', '####']],
	['V', ['#...#', '#...#', '#...#', '##.##', '.###.']],
	['R', ['####', '#..#', '####', '#.#.', '#.##']],
	[' ', ['..', '..', '..', '..', '..']],
])

// The title's pixel rows: its letters side by side, a blank column between two.
function mask_of(text: string): ReadonlyArray<string> {
	const letters = code_points(text).map((ch) => MASKS.get(ch) ?? [])

	return (letters[0] ?? []).map((_, row) => letters.map((letter) => letter[row] ?? '').join(GAP))
}

function is_lit(mask: ReadonlyArray<string>, row: number, column: number): boolean {
	return mask[row]?.[column] === LIT
}

// Whether the edge between two pixels is part of the outline: one lit, the other not.
function is_edge(mask: ReadonlyArray<string>, one: Pixel, other: Pixel): boolean {
	return is_lit(mask, ...one) !== is_lit(mask, ...other)
}

// The arms of the corner above-left of pixel (row, column): each with the two pixels it parts.
function arms_at(row: number, column: number): ReadonlyArray<readonly [number, Pixel, Pixel]> {
	const [up, left] = [row - 1, column - 1]

	return [
		[ARM.up, [up, left], [up, column]],
		[ARM.down, [row, left], [row, column]],
		[ARM.left, [up, left], [row, left]],
		[ARM.right, [up, column], [row, column]],
	]
}

// The outline's corner at the lattice point above-left of pixel (row, column).
function corner(mask: ReadonlyArray<string>, row: number, column: number): string {
	const bits = arms_at(row, column)
		.filter(([, one, other]) => is_edge(mask, one, other))
		.reduce((sum, [bit]) => sum + bit, 0)

	return BOX[bits] ?? ' '
}

// One outline row: a corner at each pixel boundary, a horizontal run across each pixel `wide` cells.
function outline_line(mask: ReadonlyArray<string>, row: number, wide: number): string {
	const width = mask[0]?.length ?? 0
	const cells = Array.from({ length: width * wide + 1 }, (_, x) => {
		const column = Math.floor(x / wide)

		if (x % wide === 0) return corner(mask, row, column)

		return is_edge(mask, [row - 1, column], [row, column]) ? '─' : ' '
	})

	return cells.join('')
}

function outlined(text: string, wide: number): ReadonlyArray<string> {
	const mask = mask_of(text)

	return Array.from({ length: mask.length + 1 }, (_, row) => outline_line(mask, row, wide))
}

function filled(text: string, wide: number): ReadonlyArray<string> {
	return mask_of(text).map((line) =>
		code_points(line)
			.map((pixel) => (pixel === LIT ? FILL : ' ').repeat(wide))
			.join(''),
	)
}

// The board's three-row banner letters, as lines.
function banner_lines(text: string): ReadonlyArray<string> {
	const width = banner_width(text)
	const grid = Array.from({ length: BANNER_ROWS }, () =>
		Array.from({ length: width }, (): [string, string] => [' ', '']),
	)

	banner(grid, { x: 0, w: width, top: 0 }, text, '')

	return grid.map((row) => row.map(([ch]) => ch).join(''))
}

function look_of(): Look {
	const asked = process.env[TITLE_ENV]

	return LOOKS.find((look) => look === asked) ?? 'outline'
}

function width_of(lines: ReadonlyArray<string>): number {
	return Math.max(...lines.map((line) => line.length))
}

// Our own letters drawn `look`'s way: their pixels two cells wide where they fit in `room`, else one.
function pixel_lines(text: string, look: Look, room: number): ReadonlyArray<string> {
	const draw = look === 'outline' ? outlined : filled
	const wide = draw(text, WIDE)

	return width_of(wide) > room ? draw(text, 1) : wide
}

// The title's lines for a grid `room` cells wide, in the look `JOSH_BOARD_CODEC_TITLE` asks for.
function lettering(text: string, room: number): Lettering {
	const look = look_of()
	const lines = look === 'block' ? banner_lines(text) : pixel_lines(text, look, room)

	return { lines, w: width_of(lines) }
}

const run_board_theme_codec_over_title = { lettering, mask_of, outlined }

export { run_board_theme_codec_over_title }
