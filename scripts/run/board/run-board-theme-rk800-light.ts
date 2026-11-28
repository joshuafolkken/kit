import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_rk800_mode } from './run-board-theme-rk800-mode'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's bands of light over a ROW's reconstruction view, drawn last: each a
// translucent pane over the area's own cells — their ground and their text mixed toward the
// band's colour, as scan mode's panes are (`run-board-theme-rk800-mode.ts` → `pane_style`) — so a
// band tints what it passes and moves or overwrites no glyph.
// - The completion's sweep: as the reconstruction completes, a band of the confirmed clues' blue
//   crosses the area once, left to right.
//
// Source (video JASyd9kQqnM, The Hostage): the view turning blue at the completion, 369.5 to
// 371 s. Chosen, the source showing a fade and no band: the sweep itself, its width and its ticks.

const { restyle } = run_board_theme_host_grid
const { share_of } = run_board_theme_draw
const { pane_style } = run_board_theme_rk800_mode
const { EVENTS, event_rgb } = run_board_theme_rk800_scrub

// The completion's sweep: the ticks it takes from the tick after the completion, and its columns.
const SWEEP = { ticks: 9, band: 8 }

// A band of light `width` columns wide from column `from` of the pane, over all its rows.
function band(pane: Pane, from: number, width: number, tone: string): void {
	const { x, y, w, h } = pane.box
	const [first, past] = [x + Math.max(0, from), x + Math.min(w, from + width)]
	const style = pane_style(tone)

	restyle(
		pane.grid,
		(_, cell_x, cell_y) => cell_y >= y && cell_y < y + h && cell_x >= first && cell_x < past,
		() => style,
	)
}

// The completion's sweep, `scrub.since` ticks after the completion: its front runs from the
// area's left edge to a band's width past its right.
function sweep(scrub: Scrub): void {
	const { pane, since } = scrub
	const front = Math.round(share_of(since, 0, SWEEP.ticks) * (pane.box.w + SWEEP.band))

	if (!scrub.is_done || since < 1 || since > SWEEP.ticks) return
	band(pane, front - SWEEP.band, SWEEP.band, event_rgb(scrub, EVENTS - 1))
}

// The view's bands of light at this tick.
function lights(scrub: Scrub): void {
	sweep(scrub)
}

const run_board_theme_rk800_light = { SWEEP, lights }

export { run_board_theme_rk800_light }
