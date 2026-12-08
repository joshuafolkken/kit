import type { ThemeAddon } from '#scripts/run/board/theme/addon/run-board-theme-addon-api'
import { run_board_theme_ghost_addon } from '#scripts/run/board/theme/ghost/run-board-theme-ghost-addon'

// What stands for `run-board-theme-addon-load.ts` where the board's view is bundled for a browser
// (`scripts/build/build-board-web.ts`): the theme add-ons bundled with the view, listed as they are, as
// the bundle's format holds no top-level await and a browser has no installed packages to find.

const ADDONS: ReadonlyArray<ThemeAddon> = [run_board_theme_ghost_addon.ADDON]

const run_board_theme_addon_load = { ADDONS }

export { run_board_theme_addon_load }
