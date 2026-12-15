import type { ThemeFactory } from './host/run-board-theme-host-types'

// The board-naming rule alone, with no import that loads a theme or an add-on: a themed board is named
// `josh-` and the name its theme shows. `run-board-theme-display.ts` picks that shown name from the
// loaded themes; the add-on testing entry picks it from the add-on's own definition, so its tests name
// the board the same way whether or not the add-on is built.

// The board's name for a theme that shows `shown`.
function board_name(shown: string): string {
	return `josh-${shown}`
}

// `factory` with the board it builds named for a theme that shows `shown`.
function named_as(factory: ThemeFactory, shown: string): ThemeFactory {
	return (api) => ({ ...factory(api), board: board_name(shown) })
}

const run_board_theme_board_name = { board_name, named_as }

export { run_board_theme_board_name }
