import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { ThemeState } from './run-board-theme-host-types'
import { run_board_theme_rk800_after } from './run-board-theme-rk800-after'
import { run_board_theme_rk800_light } from './run-board-theme-rk800-light'
import { run_board_theme_rk800_scrub } from './run-board-theme-rk800-scrub'
import { run_board_theme_rk800_stamp } from './run-board-theme-rk800-stamp'
import { run_board_theme_rk800_wall } from './run-board-theme-rk800-wall'

// Whether the rk800 board moves between ticks (`ThemeModule.moving`), by the very branches
// `run-board-theme-rk800.ts` draws it by: true exactly while one of its effects that reads the
// moment's share of the tick moves, so the idle board takes a frame a tick.

const { PEAK_TICKS } = run_board_theme_host_state
const { is_returning } = run_board_theme_rk800_after
const { is_sweeping } = run_board_theme_rk800_light
const { is_head_moving, played_of } = run_board_theme_rk800_scrub
const { is_stamping } = run_board_theme_rk800_stamp
const { wall_age } = run_board_theme_rk800_wall

// A NOTICE `age` ticks old: the colour's ring grows back after the peak.
function is_notice_moving(age: number): boolean {
	return age >= PEAK_TICKS && is_returning(age - PEAK_TICKS)
}

// A ROW's reconstruction: the timeline's head plays or rewinds; the completion's light sweeps.
function is_stamp_moving(state: ThemeState): boolean {
	const { row } = state

	return is_head_moving(state) || is_sweeping({ ...played_of(row), is_done: !row.is_typing })
}

function moving(state: ThemeState): boolean {
	const age = wall_age(state, state.tick)

	if (age >= 0) return is_notice_moving(age)

	return is_stamping(state) && is_stamp_moving(state)
}

const run_board_theme_rk800_moving = { moving }

export { run_board_theme_rk800_moving }
