import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rebuild_board_web } from '#scripts/build/build-board-web'
import {
	run_board_theme_addon_load,
	type LoadedAddon,
} from '#scripts/run/board/theme/run-board-theme-addon-load'

// `run:board:build`: the served board's browser bundle rebuilt in the project that runs it, with the
// theme add-ons it installs — the ones a terminal board loads (`run-board-theme-addon-load.ts`), each
// skipped one warned of as it is there — so `run:board --serve`, restarted, lists them. A browser has no
// installed packages to find, so the bundle holds the add-ons present when it was built
// (`docs/board-theme-install.md`).

// The line the build ends with: the add-ons bundled, and where.
function built_text(loaded: ReadonlyArray<LoadedAddon>, written: ReadonlyArray<string>): string {
	const names = loaded.map(({ package_name }) => package_name).join(', ')
	const where = path.dirname(written[0] ?? '')

	return `run:board:build: web board built with ${names || 'no installed theme add-ons'} in ${where}`
}

async function main(): Promise<void> {
	const { INSTALLED } = run_board_theme_addon_load
	const written = await rebuild_board_web(INSTALLED.map(({ file }) => file))

	console.info(built_text(INSTALLED, written))
}

const run_board_build_main = { built_text }

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()

export { run_board_build_main }
