import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_draw, type Pane } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_mode } from './run-board-theme-rk800-mode'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's bands of light over a ROW's reconstruction view, drawn last: each a
// translucent pane over the area's own cells — their ground and their text mixed toward the
// band's colour, as scan mode's panes are (`run-board-theme-rk800-mode.ts` → `pane_style`) — so a
// band tints what it passes and moves or overwrites no glyph.
// - The rewind's band: only while the head rewinds, a thin pale band runs right to left with it.
// - The completion's sweep: as the reconstruction completes, a band of the confirmed clues' blue
//   crosses the area once, left to right.
//
// Source (video JASyd9kQqnM, The Hostage): the scene smearing as it rewinds, 362 to 366 s; the
// view turning blue at the completion, 369.5 to 371 s. Chosen, the source showing a smear and a
// fade and no band: both bands, their widths, the rewind's colour and the sweep's ticks.

const { restyle } = run_board_theme_host_grid
const { PAIR, share_of } = run_board_theme_draw
const { TIMELINE } = run_board_theme_rk800_data
const { TONE, pane_style } = run_board_theme_rk800_mode
const { EVENTS, event_rgb, is_confirming } = run_board_theme_rk800_scrub

// The completion's sweep: the ticks it takes from the tick after the completion, and its columns.
const SWEEP = { ticks: 9, band: 8 }
// The rewind's band: its columns and its colour, the pale level of scan mode's flash.
const REWIND = { band: 3, tone: TONE.p }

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

// Whether the completion's sweep crosses the area through the tick: from the tick after the
// completion until its front is past the area's right.
function is_sweeping(scrub: Pick<Scrub, 'is_done' | 'since'>): boolean {
	return scrub.is_done && scrub.since >= 1 && scrub.since < SWEEP.ticks
}

// The completion's sweep, `scrub.since` ticks after the completion and `scrub.lapse` into the tick:
// its front runs from the area's left edge to a band's width past its right, on every frame.
function sweep(scrub: Scrub): void {
	const { pane, since, lapse } = scrub
	const front = Math.round(share_of(since + lapse, 0, SWEEP.ticks) * (pane.box.w + SWEEP.band))

	if (!scrub.is_done || since < 1 || since > SWEEP.ticks) return
	band(pane, front - SWEEP.band, SWEEP.band, event_rgb(scrub, EVENTS - 1))
}

// The rewind's band, on the head's column and one each side, from the tick after the first clue
// is confirmed — that tick is the confirmation's white — until the head is back.
function rewind_band(scrub: Scrub): void {
	const from = TIMELINE.track_x + scrub.head - Math.floor(REWIND.band / PAIR)

	if (scrub.is_rewinding && !is_confirming(scrub, 0)) {
		band(scrub.pane, from, REWIND.band, REWIND.tone)
	}
}

// The view's bands of light at the moment drawn.
function lights(scrub: Scrub): void {
	rewind_band(scrub)
	sweep(scrub)
}

const run_board_theme_rk800_light = { REWIND, SWEEP, is_sweeping, lights }

export { run_board_theme_rk800_light }
