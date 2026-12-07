import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Point } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import {
	run_board_theme_skynet_circuit,
	type Area,
	type Mark,
	type Share,
} from './run-board-theme-skynet-circuit'

// The reboot panel's white route and its triangle node (YouTube D8kezWRetKA, 1080p, 3.27-3.40 s
// after the cut at 7.00 s), and the white pads scattered over the circuit before it (2.3-2.9 s), all
// placed as shares of the area above the opening's words (`run-board-theme-skynet-reroute.ts`).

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
const { code_points } = run_board_theme_host_grid
const HALF = 2
const TWO_THIRDS = 2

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
	{ at: { x: 0.18, y: 0.15 }, ch: '▬' },
	{ at: { x: 0.43, y: 0.35 }, ch: '██' },
	{ at: { x: 0.27, y: 0.62 }, ch: '▬' },
	{ at: { x: 0.66, y: 0.2 }, ch: '▬' },
	{ at: { x: 0.74, y: 0.72 }, ch: '▬' },
	{ at: { x: 0.86, y: 0.4 }, ch: '▬' },
	{ at: { x: 0.95, y: 0.85 }, ch: '▬' },
]

// A side's columns on the apex's row and on the base's.
interface Side {
	top: number
	foot: number
}

// The triangle's rows, its apex's and base's, and its two sides.
interface Triangle {
	top: number
	base: number
	left: Side
	right: Side
}

// The column `side` stands on at row `y`, on the straight line from its top to its foot.
function side_x(side: Side, triangle: Triangle, y: number): number {
	const rows = triangle.base - triangle.top

	return Math.round(side.top + ((side.foot - side.top) * (y - triangle.top)) / rows)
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
function outline_row(triangle: Triangle, y: number): Array<Mark> {
	const above = Math.max(triangle.top, y - 1)
	const left = side_x(triangle.left, triangle, y)
	const right = side_x(triangle.right, triangle, y)
	const row = [
		...cells_between(left, side_x(triangle.left, triangle, above), y, BASE),
		...cells_between(side_x(triangle.right, triangle, above), right, y, BASE),
		{ x: left, y, ch: '╱' },
		{ x: right, y, ch: '╲' },
	]

	return y === triangle.base ? [...cells_between(left, right, y, BASE), ...row] : row
}

function region_row(triangle: Triangle, y: number): Array<Mark> {
	const left = side_x(triangle.left, triangle, y)

	return cells_between(left, side_x(triangle.right, triangle, y), y, ' ')
}

// The apex's two columns, the base's ends.
function triangle_of(area: Area): Triangle {
	const apex = at_share(area, NODE.apex)

	return {
		top: apex.y,
		base: Math.max(at_share(area, NODE.left).y, apex.y + 1),
		left: { top: apex.x, foot: at_share(area, NODE.left).x },
		right: { top: apex.x + 1, foot: at_share(area, NODE.right).x },
	}
}

// The marker in the middle of the region's row a third of the way up from the base.
function put_marker(region: ReadonlyArray<Mark>, triangle: Triangle): void {
	const marker_y = Math.round((triangle.top + triangle.base * TWO_THIRDS) / THIRDS)
	const middle = region.filter((cell) => cell.y === marker_y)
	const marker = middle[Math.floor(middle.length / HALF)]

	if (marker) marker.ch = MARKER
}

function node_of(area: Area): Node {
	const triangle = triangle_of(area)
	const { base, top } = triangle
	const rows = Array.from({ length: base - top + 1 }, (_, index) => top + index)
	const region = rows.flatMap((y) => region_row(triangle, y))

	put_marker(region, triangle)

	return { outline: rows.flatMap((y) => outline_row(triangle, y)), region, base_y: base }
}

function label_row(at: Point, line: string, row: number): Array<Mark> {
	return code_points(line).map((ch, index) => ({ x: at.x + index, y: at.y - 1 + row, ch }))
}

function label_of(area: Area): Array<Mark> {
	const at = at_share(area, LABEL)

	return LABEL_BOX.flatMap((line, row) => label_row(at, line, row))
}

// S1 from the label box's right side through S4, then S5 up to under the node's base, and into it.
function band_of(area: Area, node: Node): Array<Mark> {
	const label = at_share(area, LABEL)
	const points = [
		{ x: label.x + LABEL_W, y: label.y },
		...ROUTE.map((share) => at_share(area, share)),
	]
	const last = points.at(-1) ?? label
	const end_x = at_share(area, { x: ROUTE_END_X, y: 0 }).x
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
