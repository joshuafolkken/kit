import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { ThemeApi, ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rk800_after } from './run-board-theme-rk800-after'
import { run_board_theme_rk800_analysis } from './run-board-theme-rk800-analysis'
import { run_board_theme_rk800_header } from './run-board-theme-rk800-header'
import { run_board_theme_rk800_idle } from './run-board-theme-rk800-idle'
import { run_board_theme_rk800_light } from './run-board-theme-rk800-light'
import { run_board_theme_rk800_link } from './run-board-theme-rk800-link'
import { run_board_theme_rk800_note } from './run-board-theme-rk800-note'
import { run_board_theme_rk800_objective } from './run-board-theme-rk800-objective'
import { run_board_theme_rk800_panel } from './run-board-theme-rk800-panel'
import { run_board_theme_rk800_recon } from './run-board-theme-rk800-recon'
import { run_board_theme_rk800_rules } from './run-board-theme-rk800-rules'
import { run_board_theme_rk800_scrub } from './run-board-theme-rk800-scrub'
import { run_board_theme_rk800_stamp } from './run-board-theme-rk800-stamp'
import { run_board_theme_rk800_wall } from './run-board-theme-rk800-wall'
import { run_board_theme_rk800_watch } from './run-board-theme-rk800-watch'

// Whether the rk800 board moves between ticks (`ThemeModule.moving`), by the very branches
// `run-board-theme-rk800.ts` draws it by: true exactly while one of its effects that reads the
// moment's share of the tick moves, so the idle board takes a frame a tick.

// What the predicate reads of the board: the theme's api over it and how many section rules it has.
interface Board {
	api: ThemeApi
	rules: number
}

const { PEAK_TICKS } = run_board_theme_host_state
const { is_falling, is_objective_typing, is_returning } = run_board_theme_rk800_after
const { is_analyzing, is_head_sliding, is_scan_easing, is_tally_fading } =
	run_board_theme_rk800_analysis
const { is_heading } = run_board_theme_rk800_header
const { is_dot_moving } = run_board_theme_rk800_link
const { is_card_typing, is_prompt_sliding } = run_board_theme_rk800_recon
const { is_glinting, is_scanning } = run_board_theme_rk800_idle
const { is_rule_row, is_running } = run_board_theme_rk800_rules
const { is_sweeping } = run_board_theme_rk800_light
const { is_head_moving, played_of } = run_board_theme_rk800_scrub
const { is_stamping, is_view_fading, is_view_shown } = run_board_theme_rk800_stamp
const { is_draining, wall_age } = run_board_theme_rk800_wall
const { is_note_fading } = run_board_theme_rk800_note
const { is_menu_moving, is_standing } = run_board_theme_rk800_objective
const { is_menu_fading } = run_board_theme_rk800_panel
const { is_watching } = run_board_theme_rk800_watch

// After a NOTICE's peak, `since` ticks on: the shards fall, the colour's ring grows back and the
// objective types.
function is_after_moving(since: number): boolean {
	return is_falling(since) || is_returning(since) || is_objective_typing(since)
}

// A NOTICE `age` ticks old: up to the peak the stress climbs, with the order's prompt typing and the
// wall building; after it the header's blocks and the red drain and the rest moves.
function is_notice_moving(age: number): boolean {
	const since = age - PEAK_TICKS

	if (since < 0) return true

	return is_heading(age) || is_draining(age) || is_after_moving(since)
}

// A ROW's panel: out of the view, the idle panel's menu page fades; in it, the objective's menu
// fades, rises and leaves, then a clue's card types and the prompt's marker slides in.
function is_panel_moving(draw: ThemeDraw): boolean {
	const { api, s } = draw

	if (!is_view_shown(draw)) return is_menu_fading(draw)
	if (is_standing(draw)) return is_menu_moving(s)

	return is_card_typing(s, api.layout) || is_prompt_sliding(s, api.layout)
}

// A ROW's reconstruction: the view fades in; the timeline's head plays or rewinds; the panel moves;
// the completion's light sweeps.
function is_stamp_moving(draw: ThemeDraw): boolean {
	const { row } = draw.s
	const is_lit = is_sweeping({ ...played_of(row), is_done: !row.is_typing })
	const is_view = is_view_fading(draw) || is_head_moving(draw.s)

	return is_view || is_panel_moving(draw) || is_lit
}

// The idle board: the scan band runs down it; the glints run along the rules; the link's dot travels
// its line; the panel's menu page fades; the reticle closes in or fades.
function is_rest_moving(board: Board, draw: ThemeDraw): boolean {
	const { layout } = draw.api
	const is_panel = is_menu_fading(draw) || is_watching(draw)
	const is_light = is_scanning(layout, draw.tick) || is_glinting(layout, draw.tick, board.rules)

	return is_light || is_dot_moving(draw) || is_panel
}

// A PROGRESS line's analysis: the board eases into and out of scan mode; while the line types the
// red bar grows along the rules and the label's underline grows; once it has typed, the light runs
// out along the rules and they ease back, the tally fades and the prompt's marker slides in.
function is_analysis_moving(state: ThemeState): boolean {
	const { progress } = state
	const is_rule = progress.is_typing || is_running(progress.cooled)
	const is_head = is_tally_fading(state) || is_head_sliding(state)

	return is_scan_easing(progress) || is_rule || is_head
}

// The board under no NOTICE: a ROW's reconstruction over a line's analysis, else at rest.
function is_board_moving(board: Board, draw: ThemeDraw): boolean {
	if (is_stamping(draw.s)) return is_stamp_moving(draw)
	if (is_analyzing(draw.s)) return is_analysis_moving(draw.s)

	return is_rest_moving(board, draw)
}

// The board at `state`, read off the board itself, which nothing draws on here; the small notice on
// the THROUGHPUT rule fades over whatever plays.
function is_moving(board: Board, state: ThemeState): boolean {
	const { api } = board
	const draw = { api, grid: api.board, s: state, tick: state.tick }
	const age = wall_age(state)
	const is_part = age >= 0 ? is_notice_moving(age) : is_board_moving(board, draw)

	return is_part || is_note_fading(api.layout, state)
}

// The theme's `moving` over the board `api` lays it on, what it reads of the board found once.
function moving_of(api: ThemeApi): (state: ThemeState) => boolean {
	const { board } = api
	const found: Board = {
		api,
		rules: [...board.keys()].filter((y) => is_rule_row(board, y)).length,
	}

	return (state) => is_moving(found, state)
}

const run_board_theme_rk800_moving = { moving_of }

export { run_board_theme_rk800_moving }
