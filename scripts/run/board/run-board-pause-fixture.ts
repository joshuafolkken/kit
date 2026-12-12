import pause_fixture from './run-board-pause-fixture.json' with { type: 'json' }

// joshuafolkken/kit#9512: the pause fixture as a module, so a test in a board subdirectory reaches it
// by the `#scripts` alias, which names `.ts` modules only.
const run_board_pause_fixture = pause_fixture

export { run_board_pause_fixture }
