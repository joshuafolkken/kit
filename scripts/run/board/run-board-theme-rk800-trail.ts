import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Cell, Point } from './run-board-theme-host-types'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_mesh, type Field } from './run-board-theme-rk800-mesh'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import type { Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's afterimages through the reconstruction: the earlier places of what the head
// moves, left as dimmer outlines. `steps` is their one source — the panel's replayed figure
// (`run-board-theme-rk800-recon.ts`) and the area's boxes (`afterimages`) both stand theirs by it.
// In the area a box the head is passing leaves its outline behind the head and a row higher each
// step, in the open rows over the boxes.
//
// Source (video JASyd9kQqnM, The Hostage): the replayed figure standing doubled, 226 to 237 s and
// 354 to 372 s. Chosen, the source not giving them: how far apart the places stand, and the rise
// of the area's.

const { cell_at, code_points, repeated } = run_board_theme_host_grid
const { PAIR, is_drawn, put_in } = run_board_theme_draw
const { RGB } = run_board_theme_rk800_data
const { FRAME, fields_in, mesh_rows, sweep_x } = run_board_theme_rk800_mesh
const { ink, mix } = run_board_theme_rk800_parts

// How many earlier places stand and how far apart — wide apart behind a rewind — and how far the
// nearest is taken to the night, each farther one that much more.
const TRAIL = {
	back: { count: 4, step: 3 },
	on: { count: 2, step: -2 },
	dim: 0.35,
	fade: 0.15,
}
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

// The earlier places, the farthest first and dimmest: to the right while the head rewinds, to the
// left while it plays.
function steps(is_rewinding: boolean): Array<Step> {
	const { count, step } = is_rewinding ? TRAIL.back : TRAIL.on

	return Array.from({ length: count }, (_, index) => {
		const rank = count - index
		const dim = 1 - TRAIL.dim - index * TRAIL.fade

		return { rank, shift: rank * step, style: ink(mix(RGB.white, RGB.night, dim)) }
	})
}

// Whether the head is passing a box: crossing it, or as far past it as its text takes to fade in.
function is_passing(field: Field, scrub: Scrub): boolean {
	const x = sweep_x(scrub)
	const end = field.x + field.w
	const [from, until] = scrub.is_rewinding
		? [field.x - FRAME.fade, end]
		: [field.x, end + FRAME.fade]

	return !scrub.is_done && x >= from && x < until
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

// A box's earlier place: its bare outline `step` behind it, a row higher each step up to the
// pane's first — drawn whole or not at all, so none stands cut by a part of the view or by the
// pane's edge; the row of it on the boxes' own rows is not drawn.
function echo(over: Over, field: Field, step: Step): void {
	const inner = repeated('─', field.w - PAIR)
	const y = over.rows.length - Math.min(step.rank, over.rows.length)
	const x = field.x + step.shift
	const edges: ReadonlyArray<Edge> = [
		[{ x, y }, `┌${inner}┐`],
		[{ x, y: y + 1 }, `└${inner}┘`],
	]

	if (edges.some((edge) => !fits(over, edge))) return

	for (const [at, text] of edges) {
		if (over.rows[at.y] !== undefined) put_in(over.pane, at, text, step.style)
	}
}

// The afterimages of the boxes the head is passing, drawn after the view's own parts and never
// over one; none once the lane has typed.
function afterimages(scrub: Scrub): void {
	const [top] = mesh_rows(scrub.pane)
	const over: Over = { pane: scrub.pane, rows: rows_over(scrub.pane, top) }
	const passed = fields_in(scrub).filter((field) => is_passing(field, scrub))

	for (const field of passed) {
		for (const step of steps(scrub.is_rewinding)) echo(over, field, step)
	}
}

const run_board_theme_rk800_trail = { afterimages, is_passing, steps }

export { run_board_theme_rk800_trail }
export type { Step }
