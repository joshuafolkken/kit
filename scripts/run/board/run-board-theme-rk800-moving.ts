import type { ThemeState } from './run-board-theme-host-types'
import { run_board_theme_rk800_scrub } from './run-board-theme-rk800-scrub'
import { run_board_theme_rk800_stamp } from './run-board-theme-rk800-stamp'
import { run_board_theme_rk800_wall } from './run-board-theme-rk800-wall'

// Whether the rk800 board moves between ticks (`ThemeModule.moving`), by the very branches
// `run-board-theme-rk800.ts` draws it by: true exactly while one of its effects that reads the
// moment's share of the tick moves, so the idle board takes a frame a tick.

const { is_head_moving } = run_board_theme_rk800_scrub
const { is_stamping } = run_board_theme_rk800_stamp
const { wall_age } = run_board_theme_rk800_wall

// A ROW's reconstruction: the timeline's head plays or rewinds.
function is_stamp_moving(state: ThemeState): boolean {
	return is_head_moving(state)
}

function moving(state: ThemeState): boolean {
	if (wall_age(state, state.tick) >= 0) return false

	return is_stamping(state) && is_stamp_moving(state)
}

const run_board_theme_rk800_moving = { moving }

export { run_board_theme_rk800_moving }
