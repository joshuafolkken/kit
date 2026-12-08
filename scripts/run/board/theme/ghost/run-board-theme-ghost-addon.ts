import { run_board_sound_score } from '#scripts/run/board/sound/run-board-sound-score'
import type { ThemeAddon } from '#scripts/run/board/theme/host/run-board-theme-host-addon'
import { run_board_theme_ghost } from './run-board-theme-ghost'
import { run_board_theme_ghost_data } from './run-board-theme-ghost-data'
import { run_board_theme_ghost_names } from './run-board-theme-ghost-names'
import { run_board_theme_ghost_sound } from './run-board-theme-ghost-sound'

// The ghost theme as an add-on: its names, its row of the theme definitions and its factory, the one
// value kit reads it by (`run-board-theme-addons.ts`).

const { ASSEMBLE } = run_board_theme_ghost_data
const { GHOST, GHOST_VOICES } = run_board_theme_ghost_sound

const ADDON: ThemeAddon<'ghost'> = {
	api: 1,
	...run_board_theme_ghost_names.NAMES,
	def: {
		name: 'josh-ghost',
		// The wave of digits, a letter a tick for as long as the wave runs.
		intro: { line: ASSEMBLE.line, letter_ms: ASSEMBLE.letter_ms },
		typing: GHOST_VOICES.typing_wav,
		typed_end: GHOST_VOICES.typed_wav,
		score: run_board_sound_score.score_of(GHOST),
	},
	factory: run_board_theme_ghost.theme,
}

const run_board_theme_ghost_addon = { ADDON }

export { run_board_theme_ghost_addon }
