import { run_board_theme_draw, type Pane, type ThemeDraw } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Cell, ThemeState } from './run-board-theme-host-types'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_mesh } from './run-board-theme-rk800-mesh'
import { run_board_theme_rk800_mode } from './run-board-theme-rk800-mode'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_recon } from './run-board-theme-rk800-recon'
import { run_board_theme_rk800_replay, type ClueInks } from './run-board-theme-rk800-replay'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's ROW: the reconstruction view. THROUGHPUT and USAGE left of the panel go dark;
// a fact is stamped in two weights beside a blue chip, wiped in from the left, over the scrub's
// moving parts (`run-board-theme-rk800-scrub.ts`) and under the lane's wireframe and its clue cards
// (`run-board-theme-rk800-mesh.ts`, `run-board-theme-rk800-replay.ts`). The panel plays the
// investigation in its order — clue analysis, RECONSTRUCT, the replayed figure, the padlock
// (`run-board-theme-rk800-recon.ts`).
//
// Source (video JASyd9kQqnM, The Hostage): the stamped fact 285 s; the reconstruction — its
// timeline, L2 / R2 and RECONSTRUCT COMPLETE — 358–372 s.

const { repeated } = run_board_theme_host_grid
const { active } = run_board_theme_host_state
const { PAIR, clear_pane, data_pane, put_in, share_of } = run_board_theme_draw
const { PANEL, RGB, STAMP } = run_board_theme_rk800_data
const { boxes, ghosts } = run_board_theme_rk800_mesh
const { ink, mix } = run_board_theme_rk800_parts
const { panel } = run_board_theme_rk800_recon
const { BRIGHT, FLASH, clues, dim_pane, fields_of, tally } = run_board_theme_rk800_replay
const { lane_art, scrub_of, timeline } = run_board_theme_rk800_scrub
const { VIEW, is_leaving, mode_of, scan_mode } = run_board_theme_rk800_mode

function is_stamping(state: ThemeState): boolean {
	return active(state.row, STAMP.tail)
}

// The fact as far as it has wiped in: `shown` letters across its lines, in its own styles or the
// white of the moment it settles.
function fact(pane: Pane, shown: number, inks: ClueInks): void {
	const rule = Math.min(STAMP.rule_w, shown - STAMP.rule_after)
	const [x, thin_x] = [STAMP.text_x, STAMP.thin_x]

	put_in(pane, { x, y: 1 }, STAMP.lead.slice(0, shown), inks.line)
	put_in(pane, { x: STAMP.chip_x, y: PAIR }, '▌', inks.chip)
	put_in(
		pane,
		{ x, y: PAIR },
		STAMP.bold.slice(0, Math.max(0, shown - STAMP.bold_after)),
		inks.title,
	)
	put_in(
		pane,
		{ x: thin_x, y: PAIR },
		STAMP.thin.slice(0, Math.max(0, shown - STAMP.thin_after)),
		inks.line,
	)

	// A pane a row short gives the rule's row to the lane's line-art.
	if (pane.box.h >= PANEL.rows) {
		put_in(pane, { x, y: PAIR + 1 }, repeated('─', rule), ink(RGB.plate))
	}
}

// What the scrub moves: the lane's line-art, its doubled outlines and the timeline; dimmed once the
// lane has settled — settled is bright, moving is dim.
function moving(draw: ThemeDraw, scrub: Scrub): void {
	const { cooled } = draw.s.row

	clear_pane(scrub.pane)
	lane_art(draw, scrub)
	ghosts(draw, scrub)
	timeline(scrub)
	if (scrub.is_done && cooled >= STAMP.flash) dim_pane(scrub.pane)
}

// The area as the reconstruction view: the scrub's parts, then what settles — the fact, the clue
// cards and the lane's wireframe fields, white the moment the lane has typed.
function area(draw: ThemeDraw, scrub: Scrub): void {
	const { cooled, start } = draw.s.row
	const inks = scrub.is_done && cooled < STAMP.flash ? FLASH : BRIGHT

	moving(draw, scrub)
	fact(scrub.pane, Math.max(0, draw.tick - start - VIEW.from) * STAMP.pace, inks)
	clues(draw, scrub, inks)
	boxes(draw, scrub, inks)
	tally(draw, scrub)
}

// The reconstruction view over the board: the area and the panel.
function view(draw: ThemeDraw): void {
	const scrub = scrub_of(draw, fields_of(draw).length)

	area(draw, scrub)
	panel(draw, scrub)
}

// A cell of the view while it comes in: one ink easing from the settled room's to the text's.
function faded(cell: Cell, age: number): Cell {
	if (age >= VIEW.clear) return cell

	return [cell[0], ink(mix(RGB.deep, RGB.text, share_of(age, VIEW.from, VIEW.clear - VIEW.from)))]
}

// The view's rows `by` cells right of their place, the board as it stood showing left of them.
function slid(draw: ThemeDraw, under: ReadonlyArray<ReadonlyArray<Cell>>, by: number): void {
	const { box } = data_pane(draw)
	const age = draw.tick - draw.s.row.start

	for (let { y } = box; y < box.y + box.h; y++) {
		const row = [...(draw.grid[y] ?? [])]
		const moved = row.map((cell, x) =>
			x - by < box.x ? (under[y]?.[x] ?? cell) : faded(row[x - by] ?? cell, age),
		)

		draw.grid[y]?.splice(0, moved.length, ...moved)
	}
}

// The view coming in where the objective panel does (video GHgSKxaCq1Q, 532.30 s): from tick 9,
// legible by tick 13, sliding in from the right until tick 20 — after the mosaic.
function arriving(draw: ThemeDraw, age: number): void {
	const under = draw.grid.map((row) => [...row])
	const left = 1 - share_of(age, VIEW.from, VIEW.settled - VIEW.from)

	view(draw)
	if (age < VIEW.settled) slid(draw, under, Math.round(left * VIEW.slide))
}

// ROW: the board enters scan mode, then the data gives way to the reconstruction view; as the ROW
// ends the view closes and the board leaves scan mode.
function stamp(draw: ThemeDraw): void {
	const mode = mode_of(draw)

	scan_mode(draw, mode)
	if (mode.age >= VIEW.from && !is_leaving(mode)) arriving(draw, mode.age)
}

const run_board_theme_rk800_stamp = { is_stamping, stamp }

export { run_board_theme_rk800_stamp }
