import type { Point } from './run-board-theme-host-types'

// The circuit board inside the reboot's orange panel (`run-board-theme-skynet-reroute.ts`), read on the
// 1080p section of YouTube D8kezWRetKA (7.00 s is the cut; panel shares: x right, y down): dense
// dark-red traces in bundles of parallel lines with 45° and 90° bends, a diagonal bundle at the left,
// small pads, rows of tiny unreadable text along the top and bottom edges (2.20-3.17 s); then the white
// route drawn left to right to a triangle node (3.27-3.40 s). A grid cannot hold the film's density:
// the bundles below keep its character, their lines more as the panel grows. Every place is a share of
// its area, so the picture is fixed per size.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a picture is its numbers: shares of the panel */

// A box of cells: its left column, top row, width and height.
interface Area {
	x: number
	y: number
	w: number
	h: number
}

type Share = readonly [number, number]

// One drawn character at a cell.
interface Mark {
	x: number
	y: number
	ch: string
}

// The characters a line is drawn in: across, up and down, the two diagonals, and the four 90° bends
// keyed by the sides they join (L/R, then U/D).
interface Ink {
	h: string
	v: string
	fall: string
	rise: string
	corners: Readonly<Record<string, string>>
}

type Kind = 'h' | 'v' | 'fall' | 'rise'

const THIN_INK: Ink = {
	h: '─',
	v: '│',
	fall: '╲',
	rise: '╱',
	corners: { LD: '┐', LU: '┘', RD: '┌', RU: '└' },
}
// The route: the film's band is two to three traces wide, so heavy lines, and for its diagonals the
// quarter blocks, the one heavy diagonal a terminal has (value chosen).
const HEAVY_INK: Ink = {
	h: '━',
	v: '┃',
	fall: '▚',
	rise: '▞',
	corners: { LD: '┓', LU: '┛', RD: '┏', RU: '┗' },
}

// A bundle: one trace's path as shares of the panel, its lines' count as a share of the panel's
// height (one at least), the cells each next line is moved by, and whether each line ends on a pad.
// Places and counts are ours: the film's traces are too dense to copy one by one.
interface Bundle {
	path: ReadonlyArray<Share>
	thick: number
	step: Share
	pad?: boolean
}

const BUNDLES: ReadonlyArray<Bundle> = [
	// The diagonal bundle at the left.
	{
		path: [
			[0, 0.12],
			[0.05, 0.12],
			[0.17, 0.62],
			[0.17, 1],
		],
		thick: 0.2,
		step: [-1, 1],
	},
	{
		path: [
			[0.08, 0.05],
			[0.42, 0.05],
			[0.5, 0.22],
			[1, 0.22],
		],
		thick: 0.12,
		step: [-1, 1],
	},
	// 90° bends on the right.
	{
		path: [
			[1, 0.36],
			[0.8, 0.36],
			[0.8, 0.52],
			[0.62, 0.52],
		],
		thick: 0.12,
		step: [1, 1],
		pad: true,
	},
	{
		path: [
			[0, 0.8],
			[0.28, 0.8],
			[0.36, 0.94],
			[0.7, 0.94],
			[0.78, 0.8],
			[1, 0.8],
		],
		thick: 0.1,
		step: [0, 1],
	},
	{
		path: [
			[0.92, 0],
			[0.92, 0.28],
			[0.86, 0.4],
			[0.86, 0.72],
		],
		thick: 0.1,
		step: [1, 0],
		pad: true,
	},
	{
		path: [
			[0.28, 0.3],
			[0.4, 0.3],
			[0.46, 0.44],
		],
		thick: 0.06,
		step: [-1, 1],
		pad: true,
	},
	{
		path: [
			[0.24, 0.48],
			[0.36, 0.48],
		],
		thick: 0.06,
		step: [0, 1],
		pad: true,
	},
	{
		path: [
			[0.54, 0.68],
			[0.66, 0.68],
			[0.66, 0.6],
		],
		thick: 0.06,
		step: [1, 1],
		pad: true,
	},
]

// The rows of tiny text along the panel's top and bottom edges: dim marks, no words (the film's are
// unreadable).
const TINY = '⠶⠖⠆⠲ ⠖⠶⠒⠄ ⠶⠲⠆ ⠒⠖⠶⠂  ⠲⠒⠆ '
const TINY_INSET = 2

// The route, as shares of the area given to it: a small rounded label box at the left edge, then S1
// to S4 as read; S5 rises up-right from S4's end at 0.56 to the node's base (it ends at 0.66 in the
// film, under the base).
const LABEL: Share = [0.01, 0.35]
const LABEL_BOX = ['╭──╮', '│▪▪┝', '╰──╯']
const LABEL_W = 4
const ROUTE: ReadonlyArray<Share> = [
	[0.12, 0.35],
	[0.3, 0.37],
	[0.42, 0.77],
	[0.475, 0.76],
]
const ROUTE_END_X = 0.56
// The triangle node: apex, the base's ends; a small unreadable marker inside.
const NODE = {
	apex: [0.59, 0.39] as Share,
	left: [0.52, 0.59] as Share,
	right: [0.66, 0.59] as Share,
}
const BASE = '▁'
const MARKER = '▪'
const PAD = '▪'
const THIRDS = 3

function at_share(area: Area, [fx, fy]: Share): Point {
	return { x: area.x + Math.round(fx * (area.w - 1)), y: area.y + Math.round(fy * (area.h - 1)) }
}

function is_inside(area: Area, at: Point): boolean {
	return at.x >= area.x && at.x < area.x + area.w && at.y >= area.y && at.y < area.y + area.h
}

// The cells from `from` (not included) to `to`, one step at a time: across, up or down, or diagonal.
function line_cells(from: Point, to: Point): Array<Point> {
	const dx = to.x - from.x
	const dy = to.y - from.y
	const steps = Math.max(Math.abs(dx), Math.abs(dy))

	return Array.from({ length: steps }, (_, index) => ({
		x: from.x + Math.round((dx * (index + 1)) / steps),
		y: from.y + Math.round((dy * (index + 1)) / steps),
	}))
}

function path_cells(points: ReadonlyArray<Point>): Array<Point> {
	const cells = points.slice(0, 1)

	for (const [index, point] of points.slice(1).entries()) {
		cells.push(...line_cells(points[index] ?? point, point))
	}

	return cells
}

function kind_of(step: Point): Kind {
	if (step.y === 0) return 'h'
	if (step.x === 0) return 'v'

	return step.x * step.y > 0 ? 'fall' : 'rise'
}

// The side of its cell a step moving by `delta` along `sides` (its lower side first) comes in from,
// or leaves by.
function side_of(delta: number, is_in: boolean, sides: string): string {
	const low = sides.charAt(0)
	const high = sides.charAt(1)
	const leaves_by = delta > 0 ? high : low

	if (!is_in) return leaves_by

	return leaves_by === high ? low : high
}

// The sides a bend joins: the across step's and the up-or-down step's, each the side it comes in
// from (`is_in`) or leaves by.
function corner(
	ink: Ink,
	across: { step: Point; is_in: boolean },
	upright: { step: Point; is_in: boolean },
): string {
	const side_x = side_of(across.step.x, across.is_in, 'LR')
	const side_y = side_of(upright.step.y, upright.is_in, 'UD')

	return ink.corners[`${side_x}${side_y}`] ?? ink.h
}

function glyph_at(ink: Ink, into: Point, out: Point): string {
	const kinds = `${kind_of(into)}${kind_of(out)}`

	if (kinds === 'hv') return corner(ink, { step: into, is_in: true }, { step: out, is_in: false })
	if (kinds === 'vh') return corner(ink, { step: out, is_in: false }, { step: into, is_in: true })

	return ink[kind_of(into)]
}

function step_of(from: Point | undefined, to: Point | undefined): Point | undefined {
	return from && to ? { x: to.x - from.x, y: to.y - from.y } : undefined
}

// A path's cells, each drawn by the steps into and out of it.
function inked(cells: ReadonlyArray<Point>, ink: Ink): Array<Mark> {
	return cells.map((cell, index) => {
		const into = step_of(cells[index - 1], cell)
		const out = step_of(cell, cells[index + 1])

		return {
			...cell,
			ch: glyph_at(ink, into ?? out ?? { x: 1, y: 0 }, out ?? into ?? { x: 1, y: 0 }),
		}
	})
}

function bundle_line(area: Area, bundle: Bundle, line: number): Array<Mark> {
	const points = bundle.path.map((share) => {
		const at = at_share(area, share)

		return { x: at.x + line * bundle.step[0], y: at.y + line * bundle.step[1] }
	})
	const marks = inked(path_cells(points), THIN_INK)
	const end = points.at(-1)

	if (end && bundle.pad === true) marks.push({ ...end, ch: PAD })

	return marks
}

// Every bundle's lines across the panel, clipped to it.
function traces(panel: Area): Array<Mark> {
	const marks = BUNDLES.flatMap((bundle) => {
		const lines = Math.max(1, Math.round(bundle.thick * panel.h))

		return Array.from({ length: lines }, (_, line) => bundle_line(panel, bundle, line))
	})

	return marks.flat().filter((mark) => is_inside(panel, mark))
}

// The panel's top or bottom row of tiny text.
function tiny_row(panel: Area, y: number): Array<Mark> {
	const width = Math.max(0, panel.w - TINY_INSET * 2)

	return Array.from({ length: width }, (_, index) => ({
		x: panel.x + TINY_INSET + index,
		y,
		ch: TINY[index % TINY.length] ?? ' ',
	})).filter((mark) => mark.ch !== ' ')
}

const run_board_theme_skynet_circuit = {
	BASE,
	HEAVY_INK,
	LABEL,
	LABEL_BOX,
	LABEL_W,
	MARKER,
	NODE,
	ROUTE,
	ROUTE_END_X,
	THIN_INK,
	THIRDS,
	at_share,
	inked,
	is_inside,
	path_cells,
	tiny_row,
	traces,
}

export type { Area, Mark, Share }
export { run_board_theme_skynet_circuit }
