import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { ThemeApi, ThemeState } from './run-board-theme-host-types'
import { run_board_theme_rk800_after } from './run-board-theme-rk800-after'
import { run_board_theme_rk800_analysis } from './run-board-theme-rk800-analysis'
import { run_board_theme_rk800_header } from './run-board-theme-rk800-header'
import { run_board_theme_rk800_idle } from './run-board-theme-rk800-idle'
import { run_board_theme_rk800_light } from './run-board-theme-rk800-light'
import { run_board_theme_rk800_link } from './run-board-theme-rk800-link'
import { run_board_theme_rk800_recon } from './run-board-theme-rk800-recon'
import { run_board_theme_rk800_rules } from './run-board-theme-rk800-rules'
import { run_board_theme_rk800_scrub } from './run-board-theme-rk800-scrub'
import { run_board_theme_rk800_stamp } from './run-board-theme-rk800-stamp'
import { run_board_theme_rk800_wall } from './run-board-theme-rk800-wall'

// Whether the rk800 board moves between ticks (`ThemeModule.moving`), by the very branches
// `run-board-theme-rk800.ts` draws it by: true exactly while one of its effects that reads the
// moment's share of the tick moves, so the idle board takes a frame a tick.

// What the predicate reads of the board: the theme's api over it and how many section rules it has.
interface Board {
	api: ThemeApi
	rules: number
}

const { PEAK_TICKS } = run_board_theme_host_state
const { is_objective_typing, is_returning } = run_board_theme_rk800_after
const { is_analyzing, is_head_sliding, is_underlining } = run_board_theme_rk800_analysis
const { is_prompting } = run_board_theme_rk800_header
const { is_dot_moving } = run_board_theme_rk800_link
const { is_card_typing, is_prompt_sliding } = run_board_theme_rk800_recon
const { is_glinting } = run_board_theme_rk800_idle
const { is_rule_row, is_running } = run_board_theme_rk800_rules
const { is_sweeping } = run_board_theme_rk800_light
const { is_head_moving, played_of } = run_board_theme_rk800_scrub
const { is_stamping } = run_board_theme_rk800_stamp
const { is_draining, wall_age } = run_board_theme_rk800_wall

// A NOTICE `age` ticks old: the order's prompt types; after the peak the colour's ring grows back
// and the objective types.
function is_notice_moving(age: number): boolean {
	const since = age - PEAK_TICKS

	if (since < 0) return is_prompting(age)

	return is_draining(age) || is_returning(since) || is_objective_typing(since)
}

// A ROW's reconstruction: the timeline's head plays or rewinds; a clue's card types; the prompt's
// marker slides in; the completion's light sweeps.
function is_stamp_moving(board: Board, state: ThemeState): boolean {
	const { row } = state
	const { layout } = board.api
	const is_lit = is_sweeping({ ...played_of(row), is_done: !row.is_typing })
	const is_panel = is_card_typing(state, layout) || is_prompt_sliding(state, layout)

	return is_head_moving(state) || is_panel || is_lit
}

// The idle board: the glints run along the rules; the link's dot travels its line — the route read
// off the board itself, which nothing draws on here.
function is_rest_moving(board: Board, state: ThemeState): boolean {
	const { api } = board
	const draw = { api, grid: api.board, s: state, tick: state.tick }

	return is_glinting(api.layout, state.tick, board.rules) || is_dot_moving(draw)
}

// A PROGRESS line's analysis: the label's underline grows; once the line has typed, the light runs
// out along the rules and the prompt's marker slides in.
function is_analysis_moving(state: ThemeState): boolean {
	const { progress } = state
	const is_lit = !progress.is_typing && is_running(progress.cooled)

	return is_underlining(progress, state.tick) || is_lit || is_head_sliding(state)
}

// The board under no NOTICE: a ROW's reconstruction over a line's analysis, else at rest.
function is_board_moving(board: Board, state: ThemeState): boolean {
	if (is_stamping(state)) return is_stamp_moving(board, state)
	if (is_analyzing(state)) return is_analysis_moving(state)

	return is_rest_moving(board, state)
}

function is_moving(board: Board, state: ThemeState): boolean {
	const age = wall_age(state, state.tick)

	if (age >= 0) return is_notice_moving(age)

	return is_board_moving(board, state)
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
