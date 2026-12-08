import type { ThemeAddon } from '#scripts/run/board/theme/addon/run-board-theme-addon-api'
import { run_board_theme_ghost } from './run-board-theme-ghost'
import { run_board_theme_ghost_data } from './run-board-theme-ghost-data'
import { run_board_theme_ghost_names } from './run-board-theme-ghost-names'
import { run_board_theme_ghost_sound } from './run-board-theme-ghost-sound'

// The ghost theme as an add-on: its names, its row of the theme definitions as data and its factory,
// the one value kit reads it by (`run-board-theme-addons.ts`).

const { ASSEMBLE } = run_board_theme_ghost_data
const { GHOST, GHOST_END, GHOST_LETTER } = run_board_theme_ghost_sound

const ADDON: ThemeAddon<'ghost'> = {
	api: 1,
	...run_board_theme_ghost_names.NAMES,
	def: {
		name: 'josh-ghost',
		// The wave of digits, a letter a tick for as long as the wave runs.
		intro: { line: ASSEMBLE.line, letter_ms: ASSEMBLE.letter_ms },
		sound: { palette: GHOST, letter: GHOST_LETTER, end: GHOST_END },
	},
	factory: run_board_theme_ghost.theme,
}

const run_board_theme_ghost_addon = { ADDON }

export { run_board_theme_ghost_addon }
