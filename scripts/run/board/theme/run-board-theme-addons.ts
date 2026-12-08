import { run_board_sound_palettes_extra } from '#scripts/run/board/sound/run-board-sound-palettes-extra'
import { run_board_sound_score } from '#scripts/run/board/sound/run-board-sound-score'
import type { ThemeAddon } from './addon/run-board-theme-addon-api'
import type { ThemeDefinition } from './host/run-board-theme-host-addon'
import { run_board_theme_addon_load } from './run-board-theme-addon-load'

// The theme add-ons kit draws, after its built-in themes and in demo key order, as loaded before the
// first frame (`run-board-theme-addon-load.ts`). Their names are read apart, without loading them, by
// the names table (`run-board-theme-names.ts` → `ADDON_NAMES`); a named value that did not load fails
// `THEME_DEFS` at load.
const { ADDONS } = run_board_theme_addon_load

// An add-on's row of the theme definitions: its data, with the WAVs its sound is written to — kit's to
// write, so an add-on ships its sound as data alone.
function definition_of(addon: ThemeAddon): ThemeDefinition {
	const { name, intro, sound } = addon.def
	const voices = run_board_sound_palettes_extra.voices_of(
		sound.palette.name,
		sound.letter,
		sound.end,
	)

	return {
		name,
		intro,
		typing: voices.typing_wav,
		typed_end: voices.typed_wav,
		score: run_board_sound_score.score_of(sound.palette),
	}
}

// Each add-on's row of the theme definitions, by its value.
function defs_of(): Readonly<Record<string, ThemeDefinition>> {
	return Object.fromEntries(ADDONS.map((addon) => [addon.value, definition_of(addon)]))
}

// Each add-on's factory, by its value.
function factories_of(): ReadonlyArray<readonly [string, ThemeAddon['factory']]> {
	return ADDONS.map((addon) => [addon.value, addon.factory] as const)
}

const run_board_theme_addons = { ADDONS, definition_of, defs_of, factories_of }

export { run_board_theme_addons }
