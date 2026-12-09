import { run_board_theme_addon_fixture } from './run-board-theme-addon-fixture'
import { run_board_theme_addon_testing } from './run-board-theme-addon-testing'

// The testing entry's motion check run as a theme repository runs it for its own add-on — the one call
// it makes — here on the test-only add-on: every board size, every scene.

run_board_theme_addon_testing.motion_suite(run_board_theme_addon_fixture.ADDON)
