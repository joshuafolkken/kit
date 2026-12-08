import { run_board_theme_addon_testing } from '#scripts/run/board/theme/addon/run-board-theme-addon-testing'
import { run_board_theme_ghost_addon } from './run-board-theme-ghost-addon'

// The ghost add-on through kit's motion check: every board size, every scene — the one call a theme
// repository makes for its own add-on.

run_board_theme_addon_testing.motion_suite(run_board_theme_ghost_addon.ADDON)
