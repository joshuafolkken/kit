import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_draw, type ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_grid } from './run-board-theme-rk800-grid'
import { run_board_theme_rk800_guide } from './run-board-theme-rk800-guide'
import { run_board_theme_rk800_light } from './run-board-theme-rk800-light'
import { run_board_theme_rk800_mode } from './run-board-theme-rk800-mode'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_recon } from './run-board-theme-rk800-recon'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's ROW: the investigation of the new lane. The board enters scan mode
// (`run-board-theme-rk800-mode.ts`); THROUGHPUT and USAGE left of the panel become the
// reconstruction view — the faint grid (`run-board-theme-rk800-grid.ts`), the drifting dots and
// each clue's pin, then its caption, over it (`run-board-theme-rk800-guide.ts`), and the timeline
// under them (`run-board-theme-rk800-scrub.ts`); the panel shows the objective's menu, then
// the investigation in its order (`run-board-theme-rk800-recon.ts`); as the ROW ends the view
// closes and the board leaves scan mode.
//
// Source: the mode and the menu, video GHgSKxaCq1Q (Public Enemy), 399.398 s and 532.329 s; the
// investigation, video JASyd9kQqnM (The Hostage), 214 to 237 s and 354 to 372 s.

const { restyle } = run_board_theme_host_grid
const { active } = run_board_theme_host_state
const { clear_pane, data_pane, share_of } = run_board_theme_draw
const { RGB, STAMP } = run_board_theme_rk800_data
const { grid_lines, grid_nodes } = run_board_theme_rk800_grid
const { dots, overlay } = run_board_theme_rk800_guide
const { lights } = run_board_theme_rk800_light
const { ink, mix } = run_board_theme_rk800_parts
const { panel } = run_board_theme_rk800_recon
const { scrub_of, timeline } = run_board_theme_rk800_scrub
const { SETTLED, VIEW, is_leaving, mode_of, scan_mode } = run_board_theme_rk800_mode

function is_stamping(state: ThemeState): boolean {
	return active(state.row, STAMP.tail)
}

// The area as the reconstruction view: the faint grid (`run-board-theme-rk800-grid.ts`) — its
// lines, the dots over them, its nodes over the dots — under everything, the clues' captions and
// pin over it, the timeline, and the bands of light over them all
// (`run-board-theme-rk800-light.ts`).
function area(draw: ThemeDraw, scrub: Scrub): void {
	clear_pane(scrub.pane)
	grid_lines(scrub)
	dots(scrub, draw.tick)
	grid_nodes(scrub)
	overlay(scrub)
	timeline(scrub)
	lights(scrub)
}

// The view fading in where it stands, as the menu does: one ink easing from the settled room's to
// the text's until tick `clear`, on every frame.
function fade_in(draw: ThemeDraw, age: number): void {
	const { x, y, w, h } = data_pane(draw).box
	const share = share_of(age + draw.s.row.lapse, VIEW.from, VIEW.clear - VIEW.from)
	const style = ink(mix(SETTLED, RGB.text, share))

	restyle(
		draw.grid,
		(_, cell_x, cell_y) => cell_x >= x && cell_x < x + w && cell_y >= y && cell_y < y + h,
		() => style,
	)
}

// The reconstruction view over the board: the area and the panel.
function view(draw: ThemeDraw, age: number): void {
	const scrub = scrub_of(draw)

	area(draw, scrub)
	if (age < VIEW.clear) fade_in(draw, age)
	panel(draw, scrub)
}

// ROW: the board enters scan mode, then the data gives way to the reconstruction view; as the ROW
// ends the view closes and the board leaves scan mode.
function stamp(draw: ThemeDraw): void {
	const mode = mode_of(draw)

	scan_mode(draw, mode)
	if (mode.age >= VIEW.from && !is_leaving(mode)) view(draw, mode.age)
}

// The tick time stopped at for the rest of the board: a ROW's first, from then until its
// reconstruction view closes; none outside that.
function held_since(draw: ThemeDraw): number | undefined {
	const is_held = is_stamping(draw.s) && !is_leaving(mode_of(draw))

	return is_held ? draw.s.row.start_tick : undefined
}

// Whether the reconstruction view fades in through the tick of `draw`.
function is_view_fading(draw: ThemeDraw): boolean {
	const mode = mode_of(draw)

	return mode.age >= VIEW.from && mode.age < VIEW.clear && !is_leaving(mode)
}

// Whether the view stands over the board at the tick of `draw`, the panel's objective menu or
// investigation in it.
function is_view_shown(draw: ThemeDraw): boolean {
	const mode = mode_of(draw)

	return mode.age >= VIEW.from && !is_leaving(mode)
}

const run_board_theme_rk800_stamp = {
	held_since,
	is_stamping,
	is_view_fading,
	is_view_shown,
	stamp,
}

export { run_board_theme_rk800_stamp }
