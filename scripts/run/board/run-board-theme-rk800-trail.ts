import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Cell, Point } from './run-board-theme-host-types'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_mesh, type Field } from './run-board-theme-rk800-mesh'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's afterimages through the reconstruction: the earlier places of what the head
// moves, left as dimmer outlines.
// - The panel's replayed figure (`run-board-theme-rk800-recon.ts`) stands its earlier places by
//   `steps` while the head rewinds.
// - In the area (`arrivals`) each box of the lane comes to its place the same way: over the ticks
//   before it stands solid it slides in from the upper left through the open rows over the boxes,
//   its earlier places behind it by the same `steps`, and drops onto its mark; as the head rewinds
//   past it, it leaves the way it came. How far a box is from its place is read from the scrub
//   alone — the box's stage a few ticks on and a few ticks back, each worked out from the share
//   the typing has then.
//
// Source (video JASyd9kQqnM, The Hostage): the replayed figure standing doubled, 226 to 237 s and
// 354 to 372 s. Chosen, the source not giving them: how far apart the places stand, and the
// area's slide — its ticks and how much faster than the panel's it is.

const { cell_at, code_points, repeated } = run_board_theme_host_grid
const { PAIR, is_drawn, put_in } = run_board_theme_draw
const { RGB } = run_board_theme_rk800_data
const { ARRIVING, built, fields_in, mesh_rows } = run_board_theme_rk800_mesh
const { ink, mix } = run_board_theme_rk800_parts
const { head_cell } = run_board_theme_rk800_scrub

// The figure's earlier places behind a rewind: how many stand and how far apart, and how far the
// nearest is taken to the night, each farther one that much more.
const TRAIL = { count: 4, step: 3, dim: 0.35, fade: 0.15 }
// The columns a tick the panel's figure slides behind a rewind on the usual board — 14 columns
// over the rewind's 8 ticks. Measured on the demo's row.
const PANEL_PACE = 1.75
// A box's slide in the area: how much faster than the panel's figure it goes, the ticks it takes,
// and the rows over its place it comes through.
const SLIDE = { ratio: 1.7, ticks: 4, rise: 2 }
// The columns a box slides a tick.
const SLIDE_STEP = Math.round(PANEL_PACE * SLIDE.ratio)
// The drifting dots' glyph: a sliding box passes over one.
const SPECK = '·'

// An earlier place: how many steps back it is (1 the nearest), its columns from the place now, and
// its ink.
interface Step {
	rank: number
	shift: number
	style: string
}

// The rows over the boxes as they stand before a box slides through them, and the pane they are
// drawn in.
interface Over {
	pane: Pane
	rows: ReadonlyArray<ReadonlyArray<Cell>>
}

// The figure's earlier places behind a rewind, to its right, the farthest first and dimmest.
function steps(): Array<Step> {
	const { count, step } = TRAIL

	return Array.from({ length: count }, (_, index) => {
		const rank = count - index
		const dim = 1 - TRAIL.dim - index * TRAIL.fade

		return { rank, shift: rank * step, style: ink(mix(RGB.white, RGB.night, dim)) }
	})
}

// Whether a box stands solid `ticks` from now — back where under 0: its stage at the head's place
// then, worked out from the share the typing has then. A tick is one letter of the scrub's span.
function is_solid_at(field: Field, scrub: Scrub, ticks: number): boolean {
	const head = head_cell(scrub.share + ticks / scrub.span, scrub.width)

	return built(field, { ...scrub, head }) === PAIR
}

// How many ticks a box is from its place — until it lands, or since the head rewound past it; 0
// where it stands, and where it is not on its way.
function away(field: Field, scrub: Scrub): number {
	if (is_solid_at(field, scrub, 0)) return 0

	for (let ticks = 1; ticks <= SLIDE.ticks; ticks++) {
		if ([ticks, -ticks].some((at) => is_solid_at(field, scrub, at))) return ticks
	}

	return 0
}

// Where a box `ticks` from its place stands, counted from that place: a row over it for the last
// tick, and before that in the rows over the boxes, `SLIDE_STEP` columns farther left each tick.
// It comes in along the top and drops, so it never crosses a box standing to its left.
function offset(ticks: number): Point {
	if (ticks <= 1) return { x: 0, y: -1 }

	return { x: -SLIDE_STEP * (ticks - 1), y: -SLIDE.rise }
}

// The pane's rows over the boxes, each short of the pane's last column as the boxes are.
function rows_over(pane: Pane, count: number): Array<Array<Cell>> {
	const { x, y, w } = pane.box

	return Array.from({ length: Math.max(0, count) }, (_, row) =>
		Array.from({ length: Math.max(0, w - 1) }, (__, column) =>
			cell_at(pane.grid, y + row, x + column),
		),
	)
}

// Whether a drawn part other than a drifting dot holds the cell.
function is_held(cell: Cell | undefined): boolean {
	return cell !== undefined && is_drawn(cell) && cell[0] !== SPECK
}

// Whether a sliding box or an earlier place of one may take the cell: no drawn part on it or
// beside it.
function is_free(row: ReadonlyArray<Cell>, x: number): boolean {
	const cells = [row[x - 1], row[x], row[x + 1]]

	return row[x] !== undefined && cells.every((cell) => !is_held(cell))
}

// An outline's row: where it starts and its glyphs.
type Edge = readonly [at: Point, text: string]

// Whether an outline's row fits whole: every cell of it free. A row on the boxes' own rows stands
// behind them and is not asked.
function fits(over: Over, [at, text]: Edge): boolean {
	const row = over.rows[at.y]

	return row === undefined || code_points(text).every((_, index) => is_free(row, at.x + index))
}

// The two rows of a box `width` wide with its corner at `at`: bare, or with `text` in its top edge.
function outline(at: Point, width: number, text?: string): [Edge, Edge] {
	const inner = repeated('─', width - PAIR)
	const top = text === undefined ? `┌${inner}┐` : `┌ ${text} ┐`

	return [
		[at, top],
		[{ x: at.x, y: at.y + 1 }, `└${inner}┘`],
	]
}

// The corner of a box `ticks` from its place, in the pane.
function corner(over: Over, field: Field, ticks: number): Point {
	const { x, y } = offset(ticks)

	return { x: field.x + x, y: over.rows.length + y }
}

// Whether a box's way is clear as far out as `ticks`: at every place from the one over its own
// out to that one its outline fits whole. A way a part of the view stands in is cut short there —
// the box shows from the nearer places on.
function is_clear(over: Over, field: Field, ticks: number): boolean {
	return Array.from({ length: ticks }, (_, index) => corner(over, field, index + 1)).every((at) =>
		outline(at, field.w).every((edge) => fits(over, edge)),
	)
}

// An outline's rows over the boxes; a row of it on the boxes' own rows is not drawn.
function lay_over(over: Over, edges: ReadonlyArray<Edge>, style: string): void {
	for (const [at, text] of edges) {
		if (over.rows[at.y] !== undefined) put_in(over.pane, at, text, style)
	}
}

// A sliding box's earlier places behind it, to its left, by the figure's own `steps` — each drawn
// whole or not at all, so none stands cut by a part of the view or by the pane's edge.
function trail(over: Over, field: Field, at: Point): void {
	for (const { shift, style } of steps()) {
		const edges = outline({ x: at.x - shift, y: at.y }, field.w)

		if (edges.every((edge) => fits(over, edge))) lay_over(over, edges, style)
	}
}

// A box `ticks` from its place, where its way is clear: its earlier places, then the box itself,
// its text in the ink it has as the head crosses it — its lower row over its own mark for the
// last tick.
function sliding(over: Over, field: Field, ticks: number): void {
	const at = corner(over, field, ticks)
	const [top, low] = outline(at, field.w, field.text)

	if (!is_clear(over, field, ticks)) return
	trail(over, field, at)
	put_in(over.pane, ...top, ARRIVING.line)
	put_in(over.pane, { x: at.x + PAIR, y: at.y }, field.text, ARRIVING.title)
	put_in(over.pane, ...low, ARRIVING.line)
}

// The boxes on their way to their places or from them, each against the view as it stands when
// its turn comes — after the view's own parts and never over one, nor over a box before it; none
// once the lane has typed.
function arrivals(scrub: Scrub): void {
	const [top] = mesh_rows(scrub.pane)

	for (const field of fields_in(scrub)) {
		const ticks = away(field, scrub)

		if (ticks > 0) sliding({ pane: scrub.pane, rows: rows_over(scrub.pane, top) }, field, ticks)
	}
}

const run_board_theme_rk800_trail = { SLIDE, SLIDE_STEP, arrivals, away, offset, steps }

export { run_board_theme_rk800_trail }
export type { Step }
