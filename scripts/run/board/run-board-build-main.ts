import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rebuild_board_web } from '#scripts/build/build-board-web'
import { atomic_write } from '#scripts/lib/atomic-write'
import { run_board_serve_bundle } from '#scripts/run/board/serve/run-board-serve-bundle'
import {
	run_board_theme_addon_load,
	type LoadedAddon,
} from '#scripts/run/board/theme/run-board-theme-addon-load'

// `run:board:build`: the served board's browser bundle rebuilt in the project that runs it, with the
// theme add-ons it installs — the ones a terminal board loads (`run-board-theme-addon-load.ts`), each
// skipped one warned of as it is there — so `run:board --serve`, restarted, lists them. A browser has no
// installed packages to find, so the bundle holds the add-ons present when it was built
// (`docs/board-theme-install.md`). It is written to the project, never to kit's install, with the
// stamp of the kit build it was made for, written last (`run-board-serve-bundle.ts`).

// The line the build ends with: the add-ons bundled, and where.
function built_text(loaded: ReadonlyArray<LoadedAddon>, directory: string): string {
	const names = loaded.map(({ package_name }) => package_name).join(', ')

	return `run:board:build: web board built with ${names || 'no installed theme add-ons'} in ${directory}`
}

async function main(): Promise<void> {
	const { INSTALLED } = run_board_theme_addon_load
	const directory = run_board_serve_bundle.project_directory()
	const stamp = await run_board_serve_bundle.kit_stamp()

	await rebuild_board_web(
		INSTALLED.map(({ file }) => file),
		directory,
	)
	atomic_write.replace_file(path.join(directory, run_board_serve_bundle.STAMP_FILE), stamp)
	console.info(built_text(INSTALLED, directory))
}

const run_board_build_main = { built_text }

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()

export { run_board_build_main }
