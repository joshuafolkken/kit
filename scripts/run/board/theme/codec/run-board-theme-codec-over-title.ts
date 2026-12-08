import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'

// The game over's title lettering, in five-row block letters of our own, never the game logo's
// typeface. The default draws them hollow (outlined in box-drawing lines), slanted (each line a cell
// further right every `SLANT` lines up) and deep (the face pushed a line down and a pixel right, solid
// where the face leaves it bare, as the letters' side). Hollow, slanted and extruded is a generic
// style; the letters stay ours. `JOSH_BOARD_CODEC_TITLE=flat` keeps the hollow letters upright and
// without depth.

const { code_points } = run_board_theme_host_grid

type Look = 'slant' | 'flat'
type Pixel = readonly [number, number]
type Span = readonly [number, number]

// The title's two layers, the same size: the face's outline and the side seen past it; and each
// line's letters, as the cells `[first, past]` they take on it.
interface Lettering {
	face: ReadonlyArray<string>
	side: ReadonlyArray<string>
	spans: ReadonlyArray<ReadonlyArray<Span>>
	// How many cells right the slant moves line `y`, carried on past the title's lines.
	lean: (y: number) => number
	w: number
}

interface Shape {
	mask: ReadonlyArray<string>
	wide: number
}

const TITLE_ENV = 'JOSH_BOARD_CODEC_TITLE'
const FLAT: Look = 'flat'
const LIT = '#'
const BLANK = ' '
const SIDE = '█'
// A letter pixel is this many cells wide where the grid has room: a cell is about twice as tall as
// it is wide.
const WIDE = 2
// One cell of lean per this many lines: every line, so each upright stroke steps evenly (a step every
// second line reads as a break in the stroke).
const SLANT = 1
const GAP = '.'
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

	return BOX[bits] ?? BLANK
}

// One outline line: a corner at each pixel boundary, a horizontal run across each pixel `wide` cells.
function outline_line(shape: Shape, row: number): string {
	const { mask, wide } = shape
	const width = mask[0]?.length ?? 0
	const cells = Array.from({ length: width * wide + 1 }, (_, x) => {
		const column = Math.floor(x / wide)

		if (x % wide === 0) return corner(mask, row, column)

		return is_edge(mask, [row - 1, column], [row, column]) ? '─' : BLANK
	})

	return cells.join('')
}

function outlined(shape: Shape): ReadonlyArray<string> {
	return Array.from({ length: shape.mask.length + 1 }, (_, row) => outline_line(shape, row))
}

// Whether the outline cell at line `y`, cell `x` lies on or inside a letter's face.
function is_covered(shape: Shape, y: number, x: number): boolean {
	const column = Math.floor(x / shape.wide)
	const columns = x % shape.wide === 0 ? [column - 1, column] : [column]

	return columns.some((at) => is_lit(shape.mask, y - 1, at) || is_lit(shape.mask, y, at))
}

// The side's line `y`, `width` cells: solid where the face pushed a line down and a pixel right
// covers a cell the face itself leaves bare.
function side_line(shape: Shape, width: number, y: number): string {
	const cells = Array.from({ length: width }, (_, x) => {
		const is_pushed = is_covered(shape, y - 1, x - shape.wide)

		return is_pushed && !is_covered(shape, y, x) ? SIDE : BLANK
	})

	return cells.join('')
}

// How many cells right line `y` of `count` leans: a cell more than the line under it every `SLANT`.
function lean_of(y: number, count: number): number {
	return Math.floor((count - 1 - y) / SLANT)
}

function slanted(lines: ReadonlyArray<string>): ReadonlyArray<string> {
	const most = lean_of(0, lines.length)

	return lines.map((line, y) => {
		const shift = lean_of(y, lines.length)

		return BLANK.repeat(shift) + line + BLANK.repeat(most - shift)
	})
}

function width_of(lines: ReadonlyArray<string>): number {
	return Math.max(0, ...lines.map((line) => line.length))
}

// Each letter's pixel columns, `[first, past]`, the space left out.
function letter_columns(text: string): ReadonlyArray<Span> {
	let at = 0

	return code_points(text).flatMap((ch) => {
		const first = at
		const width = MASKS.get(ch)?.[0]?.length ?? 0

		at += width + 1

		return ch === BLANK ? [] : [[first, first + width] as const]
	})
}

// Each letter's cells on every line, `[first, past]`: its face and the side a pixel right of it,
// moved as far right as the line leans when `is_slant`.
function spans_of(
	text: string,
	shape: Shape,
	count: number,
	is_slant: boolean,
): Lettering['spans'] {
	const { wide } = shape
	const columns = letter_columns(text)

	return Array.from({ length: count }, (_, y) => {
		const shift = is_slant ? lean_of(y, count) : 0

		return columns.map(([first, past]): Span => [
			first * wide + shift,
			(past + 1) * wide + 1 + shift,
		])
	})
}

// The hollow face alone, upright.
function flat(text: string, shape: Shape): Lettering {
	const face = outlined(shape)
	const spans = spans_of(text, shape, face.length, false)

	return { face, side: face.map(() => ''), spans, lean: () => 0, w: width_of(face) }
}

// The hollow face and its side a line down and a pixel right, both slanted.
function deep(text: string, shape: Shape): Lettering {
	const outline = outlined(shape)
	const width = width_of(outline) + shape.wide
	const face = slanted([...outline, ''].map((line) => line.padEnd(width)))
	const side = slanted(face.map((_, y) => side_line(shape, width, y)))
	const spans = spans_of(text, shape, face.length, true)

	return { face, side, spans, lean: (y) => lean_of(y, face.length), w: width_of(face) }
}

function look_of(): Look {
	return process.env[TITLE_ENV] === FLAT ? FLAT : 'slant'
}

function layers(text: string, wide: number): Lettering {
	const shape = { mask: mask_of(text), wide }

	return look_of() === FLAT ? flat(text, shape) : deep(text, shape)
}

// The title's layers for a grid `room` cells wide: its pixels two cells wide where they fit, else one.
function lettering(text: string, room: number): Lettering {
	const wide = layers(text, WIDE)

	return wide.w > room ? layers(text, 1) : wide
}

const run_board_theme_codec_over_title = { lettering, mask_of }

export type { Lettering, Span }

export { run_board_theme_codec_over_title }
