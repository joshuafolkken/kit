import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's faint grid under a ROW's reconstruction view, in the rows over the timeline:
// drawn first, so every other part of the view — the boxes, a caption, the marker, the dots —
// stands over it and it shows only in the cells they leave.
//
// Source (video JASyd9kQqnM, The Hostage), 229 s and 369.5 to 371 s, read with medium confidence:
// very faint thin blue-grey lines across the floor and the wall — a full-height vertical at the
// left, long horizontals and diagonals — small blue dots on them, a few with a tiny number beside
// them (369.5 s: one at the lower left).
// Mapping: the numbers are the board's own — the head's time in seconds and the share of the
// lane's typing played in hundredths — so they step as the head moves.
// Chosen: where the lines stand, as shares of the area's width, and both inks.

const { repeated } = run_board_theme_host_grid
const { PAIR, put_in } = run_board_theme_draw
const { RGB } = run_board_theme_rk800_data
const { ink, mix } = run_board_theme_rk800_parts
const { head_ms } = run_board_theme_rk800_scrub

// The grid: the rows at the area's foot it leaves to the timeline; the shares of the area's width
// its vertical and its two diagonals start at; the row of its horizontal; how far its lines' ink
// (the dots' steel) and its nodes' (the theme's blue) are taken to the night.
const GRID = { kept: 3, post: 0.15, rise: 0.25, fall: 0.7, level: 1, dim: 0.72, node_dim: 0.55 }
const LINE = ink(mix(RGB.steel, RGB.night, GRID.dim))
const NODE = ink(mix(RGB.blue, RGB.night, GRID.node_dim))
const SECOND_MS = 1000
const HUNDRED = 100

// The column a share of the area's width falls on.
function column(pane: Pane, share: number): number {
	return Math.round(pane.box.w * share)
}

// The lines over `rows` rows: the horizontal from the vertical across the area — clear of where a
// caption's time stands at the area's left — and on every row a cell of the vertical, of the
// diagonal rising to the right and of the one falling to the right.
function lines(pane: Pane, rows: number): void {
	const post = column(pane, GRID.post)

	put_in(pane, { x: post, y: GRID.level }, repeated('─', pane.box.w - 1 - post), LINE)

	for (let y = 0; y < rows; y++) {
		put_in(pane, { x: post, y }, '│', LINE)
		put_in(pane, { x: column(pane, GRID.rise) + rows - 1 - y, y }, '╱', LINE)
		put_in(pane, { x: column(pane, GRID.fall) + y, y }, '╲', LINE)
	}
}

// The numbers beside the two nodes at the lines' feet: the head's time in seconds, and the share
// of the typing played in hundredths.
function readings(scrub: Scrub): [string, string] {
	return [(head_ms(scrub) / SECOND_MS).toFixed(1), String(Math.round(scrub.share * HUNDRED))]
}

// The rows the grid has: those over the timeline.
function rows_of(scrub: Scrub): number {
	return scrub.pane.box.h - GRID.kept
}

// The grid's lines; none on an area with fewer than two rows over the timeline.
function grid_lines(scrub: Scrub): void {
	const rows = rows_of(scrub)

	if (rows >= PAIR) lines(scrub.pane, rows)
}

// The nodes, over the drifting dots: a bare one where each line crosses the horizontal — a single
// cell, so a part of the view over it hides it whole — and one with its number at the foot of the
// vertical and of the rising diagonal, left of the boxes, where no other part of the view stands.
function grid_nodes(scrub: Scrub): void {
	const { pane } = scrub
	const rows = rows_of(scrub)
	const [post, rise] = [column(pane, GRID.post), column(pane, GRID.rise)]
	const [seconds, hundredths] = readings(scrub)

	if (rows < PAIR) return

	for (const x of [post, rise + rows - 1 - GRID.level, column(pane, GRID.fall) + GRID.level]) {
		put_in(pane, { x, y: GRID.level }, '•', NODE)
	}

	put_in(pane, { x: post, y: rows - 1 }, `•${seconds}`, NODE)
	put_in(pane, { x: rise, y: rows - 1 }, `•${hundredths}`, NODE)
}

const run_board_theme_rk800_grid = { GRID, grid_lines, grid_nodes, readings }

export { run_board_theme_rk800_grid }
