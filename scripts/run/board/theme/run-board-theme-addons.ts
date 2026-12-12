import { run_board_sound_name } from '#scripts/run/board/sound/run-board-sound-name'
import { run_board_sound_palettes_extra } from '#scripts/run/board/sound/run-board-sound-palettes-extra'
import { run_board_sound_score } from '#scripts/run/board/sound/run-board-sound-score'
import type { ThemeAddon } from './addon/run-board-theme-addon-api'
import type { ThemeDefinition } from './host/run-board-theme-host-addon'
import { run_board_theme_addon_load } from './run-board-theme-addon-load'

// The theme add-ons kit draws, after its built-in themes and in demo key order, as loaded before the
// first frame (`run-board-theme-addon-load.ts`). Their values are read apart, without loading them, by
// the names table (`run-board-theme-names.ts`) for the usage and help; a board shows only the ones here.
const { ADDONS } = run_board_theme_addon_load

// The name an add-on's WAVs are cached under: its palette's name and a digest of its sound data. A WAV's
// file name carries kit's sources digest but not the add-on's, so without it an edited add-on sound, or
// a palette named like kit's, would play the WAV cached before.
function sound_name_of(addon: ThemeAddon): string {
	const { sound } = addon.def

	return `${sound.palette.name}-${run_board_sound_name.digest(JSON.stringify(sound))}`
}

// An add-on's row of the theme definitions: its data, with the WAVs its sound is written to — kit's to
// write, so an add-on ships its sound as data alone.
function definition_of(addon: ThemeAddon): ThemeDefinition {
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

// The names `--theme` reads as an add-on's value besides it: its display name, which the load check kept
// free of kit's names and the add-ons' values (`run-board-theme-addon-check.ts`), then its aliases.
function inputs_of(addon: ThemeAddon): ReadonlyArray<string> {
	const { display } = addon.def

	return display === undefined ? addon.aliases : [display, ...addon.aliases]
}

// The add-on's display name and aliases that `aliases` and `values` leave free: a value, or a name read
// as another value, is kept for what it names, the add-on's warned of; one read as the add-on's value
// already is kept quietly.
function free_aliases(
	addon: ThemeAddon,
	aliases: ReadonlyMap<string, string>,
	values: ReadonlySet<string>,
): Array<string> {
	return inputs_of(addon).filter((alias) => {
		const named = values.has(alias) ? alias : aliases.get(alias)

		if (named !== undefined && named !== addon.value) {
			console.warn(
				`run:board: theme add-on ${addon.value}: alias "${alias}" names ${named}; ignored`,
			)
		}

		return named === undefined
	})
}

// `aliases` with each add-on's display name and aliases joined, each read as its value; `values` are
// every theme value.
function aliases_with(
	aliases: ReadonlyMap<string, string>,
	values: ReadonlyArray<string>,
): ReadonlyMap<string, string> {
	const joined = new Map(aliases)
	const value_set = new Set(values)

	for (const addon of ADDONS) {
		for (const alias of free_aliases(addon, joined, value_set)) joined.set(alias, addon.value)
	}

	return joined
}

const run_board_theme_addons = {
	ADDONS,
	aliases_with,
	definition_of,
	defs_of,
	factories_of,
	sound_name_of,
}

export { run_board_theme_addons }
