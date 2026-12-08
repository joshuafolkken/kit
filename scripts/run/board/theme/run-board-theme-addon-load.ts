import type { ThemeAddon } from './addon/run-board-theme-addon-api'
import { run_board_theme_ghost_addon } from './ghost/run-board-theme-ghost-addon'

// The theme add-ons kit draws, loaded once by this module's top-level await, so every module that
// imports it — the theme definitions and the host's factories — reads them at load, before the board's
// first frame. The list is kit's own for now; finding installed add-on packages replaces `load` alone.
// The browser's bundle, whose format holds no top-level await, stands in for this module
// (`web/run-board-web-theme-addon-load.ts`).

async function load(): Promise<ReadonlyArray<ThemeAddon>> {
	return [run_board_theme_ghost_addon.ADDON]
}

const ADDONS = await load()

const run_board_theme_addon_load = { ADDONS }

export { run_board_theme_addon_load }
