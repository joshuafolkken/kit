import { run_board_web_theme_addon_installed } from './run-board-web-theme-addon-installed'

// What stands for `run-board-theme-addon-load.ts` where the board's view is bundled for a browser
// (`scripts/build/build-board-web.ts`): the theme add-ons bundled with the view, listed as they are, as
// the bundle's format holds no top-level await and a browser has no installed packages to find — the
// installed ones `run:board:build` bundled in.

const { ADDONS } = run_board_web_theme_addon_installed

const run_board_theme_addon_load = { ADDONS }

export { run_board_theme_addon_load }
