import type { ThemeDefinition } from '#scripts/run/board/theme/run-board-theme-defs'
import type { ThemeFactory } from './run-board-theme-host-types'

// A theme add-on's names: its value (the board's name after `josh-`) and the aliases `--theme` also
// reads as it. Kept apart so the names table (`run-board-theme-names.ts`) reads them without loading the
// theme's data, host or sound.
interface ThemeAddonNames<Value extends string = string> {
	value: Value
	aliases: ReadonlyArray<string>
}

// A theme add-on: the one value a theme ships — its names, its row of the theme definitions and the
// factory the theme host draws it by. `api` is the version of this contract it is written against.
interface ThemeAddon<Value extends string = string> extends ThemeAddonNames<Value> {
	api: 1
	def: ThemeDefinition
	factory: ThemeFactory
}

export type { ThemeAddon, ThemeAddonNames }
