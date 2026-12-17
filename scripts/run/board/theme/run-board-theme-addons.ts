import { run_board_sound_name } from '#scripts/run/board/sound/run-board-sound-name'
import { run_board_sound_palettes_extra } from '#scripts/run/board/sound/run-board-sound-palettes-extra'
import { run_board_sound_score } from '#scripts/run/board/sound/run-board-sound-score'
import type { ThemeAddon } from './addon/run-board-theme-addon-api'
import type { ThemeDefinition } from './host/run-board-theme-host-addon'
import type { InstalledAddon } from './run-board-theme-addon-code'
import { run_board_theme_addon_load } from './run-board-theme-addon-load'

// The theme add-ons kit draws, after its built-in themes and in demo key order, as loaded before the
// first frame (`run-board-theme-addon-load.ts`). Their values are read apart, without loading them, by
// the names table (`run-board-theme-names.ts`) for the usage and help; a board shows only the ones here.
const { ADDONS } = run_board_theme_addon_load

// The name an add-on's WAVs are cached under: its palette's name and a digest of its sound data with its
// code digest (`run-board-theme-addon-code.ts`). A WAV's file name carries kit's sources digest but not
// the add-on's, so without it an edited add-on sound, or a palette named like kit's, would play the WAV
// cached before; the code digest covers the sound parts that are functions, which the data drops.
function sound_name_of(addon: InstalledAddon): string {
	const { sound } = addon.def
	const text = JSON.stringify([sound, addon.code_digest])

	return `${sound.palette.name}-${run_board_sound_name.digest(text)}`
}

// An add-on's row of the theme definitions: its data, with the WAVs its sound is written to — kit's to
// write, so an add-on ships its sound as data alone.
function definition_of(addon: InstalledAddon): ThemeDefinition {
	const { intro, sound } = addon.def
	const palette = { ...sound.palette, name: sound_name_of(addon) }
	const voices = run_board_sound_palettes_extra.voices_of(palette.name, sound.letter, sound.end)

	return {
		intro,
		typing: voices.typing_wav,
		typed_end: voices.typed_wav,
		score: run_board_sound_score.score_of(palette),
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

const run_board_theme_addons = {
	ADDONS,
	definition_of,
	defs_of,
	factories_of,
	sound_name_of,
}

export { run_board_theme_addons }
