import type { FoundAddons } from '#scripts/run/board/theme/run-board-theme-addon-find'

// What stands for `run-board-theme-addon-find.ts` where the board's view is bundled for a browser
// (`scripts/build/build-board-web.ts`): a browser has no installed packages to find, so it finds none;
// the add-ons it draws are the ones bundled with the view (`run-board-web-theme-addon-load.ts`).

function find(): FoundAddons {
	return { root: undefined, kept: [], skipped: [] }
}

const run_board_theme_addon_find = { find }

export { run_board_theme_addon_find }
