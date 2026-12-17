import type { InstalledAddon } from '#scripts/run/board/theme/run-board-theme-addon-code'

// The installed theme add-ons the browser's bundle draws: none in kit's own build. `run:board:build`
// builds the bundle in a project with this module replaced by one importing each add-on the project
// installs and the terminal loads (`scripts/build/build-board-web.ts` → `installed_addons`).

const ADDONS: ReadonlyArray<InstalledAddon> = []

const run_board_web_theme_addon_installed = { ADDONS }

export { run_board_web_theme_addon_installed }
