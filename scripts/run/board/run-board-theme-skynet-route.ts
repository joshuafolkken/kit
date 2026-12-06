import type { Point } from './run-board-theme-host-types'
import {
	run_board_theme_skynet_circuit,
	type Area,
	type Mark,
	type Share,
} from './run-board-theme-skynet-circuit'

// The reboot panel's white route and its triangle node (YouTube D8kezWRetKA, 1080p, 3.27-3.40 s
// after the cut at 7.00 s), and the white pads scattered over the circuit before it (2.3-2.9 s), all
// placed as shares of the area above the opening's words (`run-board-theme-skynet-reroute.ts`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- a picture is its numbers: shares of the area */

const {
	BASE,
	HEAVY_INK,
	LABEL,
	LABEL_BOX,
	LABEL_W,
	MARKER,
	NODE,
	ROUTE,
	ROUTE_END_X,
	THIRDS,
	at_share,
	inked,
	is_inside,
	path_cells,
} = run_board_theme_skynet_circuit

// The triangle node: its outline, the lighter region inside it with its marker, and its base's row.
interface Node {
	outline: Array<Mark>
	region: Array<Mark>
	base_y: number
}

// The route in drawing order from the label box, the box, and the node it reaches.
interface Route {
	label: Array<Mark>
	band: Array<Mark>
	node: Node
}

// The white pads: about seven small ones, one larger near (0.43, 0.35) — the only place read; the
// others' places are ours.
const PADS: ReadonlyArray<{ at: Share; ch: string }> = [
	{ at: [0.18, 0.15], ch: '▬' },
	{ at: [0.43, 0.35], ch: '██' },
	{ at: [0.27, 0.62], ch: '▬' },
	{ at: [0.66, 0.2], ch: '▬' },
	{ at: [0.74, 0.72], ch: '▬' },
	{ at: [0.86, 0.4], ch: '▬' },
	{ at: [0.95, 0.85], ch: '▬' },
]

// The triangle's rows: its apex's and base's, and the columns each side starts and ends on.
interface Sides {
	top: number
	base: number
	left: Point
	right: Point
}

// The column a side stands on at row `y`, on the straight line from its top to its foot.
function side_x(from: number, to: number, sides: Sides, y: number): number {
	return Math.round(from + ((to - from) * (y - sides.top)) / (sides.base - sides.top))
}

function cells_between(from: number, to: number, y: number, ch: string): Array<Mark> {
	return Array.from({ length: Math.max(0, to - from - 1) }, (_, index) => ({
		x: from + 1 + index,
		y,
		ch,
	}))
}

// One row of the outline: a diagonal at each side, the step down from the row above drawn along the
// row's foot, the base across the last row.
function outline_row(sides: Sides, y: number): Array<Mark> {
	const at = side_x(sides.left.y, sides.left.x, sides, y)
	const above = side_x(sides.left.y, sides.left.x, sides, Math.max(sides.top, y - 1))
	const right = side_x(sides.right.y, sides.right.x, sides, y)
	const right_above = side_x(sides.right.y, sides.right.x, sides, Math.max(sides.top, y - 1))
	const row = [
		...cells_between(at, above, y, BASE),
		...cells_between(right_above, right, y, BASE),
		{ x: at, y, ch: '╱' },
		{ x: right, y, ch: '╲' },
	]

	return y === sides.base ? [...cells_between(at, right, y, BASE), ...row] : row
}

function region_row(sides: Sides, y: number): Array<Mark> {
	const at = side_x(sides.left.y, sides.left.x, sides, y)

	return cells_between(at, side_x(sides.right.y, sides.right.x, sides, y), y, ' ')
}

// The apex's two columns, the base's ends; the marker a third of the way up from the base.
function node_of(area: Area): Node {
	const apex = at_share(area, NODE.apex)
	const base = Math.max(at_share(area, NODE.left).y, apex.y + 1)
	const sides: Sides = {
		top: apex.y,
		base,
		left: { x: at_share(area, NODE.left).x, y: apex.x },
		right: { x: at_share(area, NODE.right).x, y: apex.x + 1 },
	}
	const rows = Array.from({ length: base - apex.y + 1 }, (_, index) => apex.y + index)
	const region = rows.flatMap((y) => region_row(sides, y))
	const marker_y = Math.round((apex.y + base * 2) / THIRDS)
	const middle = region.filter((cell) => cell.y === marker_y)
	const marker = middle[Math.floor(middle.length / 2)]

	if (marker) marker.ch = MARKER

	return { outline: rows.flatMap((y) => outline_row(sides, y)), region, base_y: base }
}

function label_of(area: Area): Array<Mark> {
	const at = at_share(area, LABEL)

	return LABEL_BOX.flatMap((line, row) =>
		[...line].map((ch, index) => ({ x: at.x + index, y: at.y - 1 + row, ch })),
	)
}

// S1 from the label box's right side through S4, then S5 up to under the node's base, and into it.
function band_of(area: Area, node: Node): Array<Mark> {
	const label = at_share(area, LABEL)
	const points = [
		{ x: label.x + LABEL_W, y: label.y },
		...ROUTE.map((share) => at_share(area, share)),
	]
	const last = points.at(-1) ?? label
	const end_x = at_share(area, [ROUTE_END_X, 0]).x
	const under = { x: end_x, y: Math.min(node.base_y + 1, last.y) }

	return inked(path_cells([...points, under, { x: end_x, y: node.base_y }]), HEAVY_INK)
}

function in_area(area: Area, list: ReadonlyArray<Mark>): Array<Mark> {
	return list.filter((mark) => is_inside(area, mark))
}

function route_of(area: Area): Route {
	const node = node_of(area)

	return {
		label: in_area(area, label_of(area)),
		band: in_area(area, band_of(area, node)),
		node: { ...node, outline: in_area(area, node.outline), region: in_area(area, node.region) },
	}
}

function pads_of(area: Area): Array<Mark> {
	return PADS.map((pad) => ({ ...at_share(area, pad.at), ch: pad.ch }))
}

const run_board_theme_skynet_route = { pads_of, route_of }

export type { Route }
export { run_board_theme_skynet_route }
