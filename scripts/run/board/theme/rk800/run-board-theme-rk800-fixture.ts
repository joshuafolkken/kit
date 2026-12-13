import { run_board_theme_demo_fixture } from '#scripts/run/board/theme/run-board-theme-demo-fixture'

// The rk800 theme's unit tests' shared pieces (joshuafolkken/kit#9096): the demo's board pieces of
// `run-board-theme-demo-fixture.ts`, a frame being drawn on it and a panel row as text among them.

const { HOST, draw_at, fresh_grid, panel_text, row_text, state_at } = run_board_theme_demo_fixture

const run_board_theme_rk800_fixture = {
	HOST,
	draw_at,
	fresh_grid,
	panel_text,
	row_text,
	state_at,
}

export { run_board_theme_rk800_fixture }
