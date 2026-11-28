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
// - In the area (`afterimages`) a box the head has just passed lets its outline go: it drifts away
//   along the head's way and up into the open rows over the boxes, dimmer each tick, and is gone
//   after `DRIFT.life` ticks. How long ago the head passed a box is read from the scrub alone —
//   the head's places over the last ticks, each worked out from the share the typing had then.
//
// Source (video JASyd9kQqnM, The Hostage): the replayed figure standing doubled, 226 to 237 s and
// 354 to 372 s. Chosen, the source not giving them: how far apart the places stand, and the
// drift, rise and life of the area's.

const { cell_at, code_points, repeated } = run_board_theme_host_grid
const { PAIR, is_drawn, put_in } = run_board_theme_draw
const { RGB } = run_board_theme_rk800_data
const { fields_in, mesh_rows, sweep_x } = run_board_theme_rk800_mesh
const { ink, mix } = run_board_theme_rk800_parts
const { head_cell } = run_board_theme_rk800_scrub

// The figure's earlier places behind a rewind: how many stand and how far apart, and how far the
// nearest is taken to the night, each farther one that much more.
const TRAIL = { count: 4, step: 3, dim: 0.35, fade: 0.15 }
// A box's afterimage in the area: the ticks it lives, the columns it drifts a tick, and the ticks
// it takes to rise a row.
const DRIFT = { life: 8, step: 2, rise: 3 }
// The drifting dots' glyph: an afterimage passes over one.
const SPECK = '·'

// An earlier place: how many steps back it is (1 the nearest), its columns from the place now, and
// its ink.
interface Step {
	rank: number
	shift: number
	style: string
}

// The rows over the boxes as they stood before any afterimage, and the pane they are drawn in.
interface Over {
	pane: Pane
	rows: ReadonlyArray<ReadonlyArray<Cell>>
}

// A box's afterimage: the ticks since the head passed the box, and which way it went — 1 on past
// the box's end, -1 back past its start.
interface Echo {
	field: Field
	age: number
	way: number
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

// The head's place among the boxes over the last ticks, the latest first: each from the share
// the typing had that many ticks ago — a tick is one letter of the scrub's span.
function places(scrub: Scrub): Array<number> {
	return Array.from({ length: DRIFT.life + 1 }, (_, back) => {
		const head = head_cell(scrub.share - back / scrub.span, scrub.width)

		return sweep_x({ ...scrub, head })
	})
}

// Which way the head passed a box between two of its places: 1 on past its end — the box stands
// solid — -1 back past its start — the box is taken apart — 0 neither.
function passed(field: Field, from: number, to: number): number {
	const end = field.x + field.w

	if (from < end && to >= end) return 1

	return from >= field.x && to < field.x ? -1 : 0
}

// A box's afterimage, from the latest time the head passed it within the afterimage's life.
function echo_of(field: Field, at: ReadonlyArray<number>): Echo | undefined {
	for (let age = 0; age < DRIFT.life; age++) {
		const way = passed(field, at[age + 1] ?? 0, at[age] ?? 0)

		if (way !== 0) return { field, age, way }
	}

	return undefined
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

// Whether an afterimage may take the cell: no drawn part on it or beside it.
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

// A box's afterimage at its age: its bare outline `DRIFT.step` columns farther along the head's
// way each tick, a row higher every `DRIFT.rise` ticks up to the pane's first, its ink nearer the
// night each tick — drawn whole or not at all on a tick, so none stands cut by a part of the view
// or by the pane's edge; the row of it on the boxes' own rows is not drawn.
function echo(over: Over, { field, age, way }: Echo): void {
	const inner = repeated('─', field.w - PAIR)
	const lift = Math.min(over.rows.length, 1 + Math.floor(age / DRIFT.rise))
	const [x, y] = [field.x + way * DRIFT.step * (age + 1), over.rows.length - lift]
	const style = ink(mix(RGB.white, RGB.night, (age + 1) / (DRIFT.life + 1)))
	const edges: ReadonlyArray<Edge> = [
		[{ x, y }, `┌${inner}┐`],
		[{ x, y: y + 1 }, `└${inner}┘`],
	]

	if (edges.some((edge) => !fits(over, edge))) return

	for (const [at, text] of edges) {
		if (over.rows[at.y] !== undefined) put_in(over.pane, at, text, style)
	}
}

// The afterimages of the boxes the head passed within their life, the oldest drawn first, after
// the view's own parts and never over one; none once the lane has typed.
function afterimages(scrub: Scrub): void {
	const [top] = mesh_rows(scrub.pane)
	const over: Over = { pane: scrub.pane, rows: rows_over(scrub.pane, top) }
	const at = places(scrub)
	const echoes = fields_in(scrub)
		.map((field) => echo_of(field, at))
		.filter((each) => each !== undefined)
		.toSorted((one, other) => other.age - one.age)

	if (scrub.is_done) return
	for (const each of echoes) echo(over, each)
}

const run_board_theme_rk800_trail = { DRIFT, afterimages, echo_of, steps }

export { run_board_theme_rk800_trail }
export type { Step }
