import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { error_text } from '#scripts/lib/error-message'
import type { ThemeAddon } from './addon/run-board-theme-addon-api'
import { run_board_theme_ghost_addon } from './ghost/run-board-theme-ghost-addon'
import { run_board_theme_addon_check } from './run-board-theme-addon-check'
import {
	run_board_theme_addon_find,
	type FoundAddon,
	type FoundAddons,
} from './run-board-theme-addon-find'
import { run_board_theme_names } from './run-board-theme-names'

// The theme add-ons kit draws, loaded once by this module's top-level await, so every module that
// imports it — the theme definitions and the host's factories — reads them at load, before the board's
// first frame: the ones kit ships, then each installed add-on package the names table found
// (`run-board-theme-addon-find.ts`), imported from the project that installs it. A package that cannot
// be imported or whose `ADDON` this kit cannot draw is skipped with a warning on stderr, and the board
// runs without it. The browser's bundle, whose format holds no top-level await, stands in for this
// module (`web/run-board-web-theme-addon-load.ts`); `run:board:build` bundles the installed add-ons
// this module loads into it (`run-board-build-main.ts`).

const { skipped_text } = run_board_theme_addon_find

// An installed add-on package that loaded: its name, the file it was imported from — the one the
// browser's bundle imports it by — and the add-on it exports.
interface LoadedAddon {
	package_name: string
	file: string
	addon: ThemeAddon
}

function warn(package_name: string, reason: string): void {
	console.warn(skipped_text({ package_name, reason }))
}

// The file `package_name` resolves to from the project at `root`.
function file_of(root: string, package_name: string): string {
	return createRequire(path.join(root, 'package.json')).resolve(package_name)
}

function is_record(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null
}

// The add-on `found` exports, imported from `root`; none, with a warning, where it cannot be drawn.
async function imported(root: string, found: FoundAddon): Promise<LoadedAddon | undefined> {
	const { package_name } = found

	try {
		const file = file_of(root, package_name)
		const module: unknown = await import(pathToFileURL(file).href)
		const result = run_board_theme_addon_check.checked(
			is_record(module) ? module['ADDON'] : undefined,
			found.value,
		)

		if ('addon' in result) return { package_name, file, addon: result.addon }
		warn(package_name, result.reason)
	} catch (error) {
		warn(package_name, `it cannot be loaded (${error_text.message_of(error)})`)
	}

	return undefined
}

// Each of `found`'s packages that loaded, in the order found; a package whose value was taken is
// warned of and not imported.
async function installed(
	found: FoundAddons = run_board_theme_names.FOUND,
): Promise<ReadonlyArray<LoadedAddon>> {
	const { root, kept, skipped } = found

	for (const skip of skipped) console.warn(skipped_text(skip))
	if (root === undefined) return []
	const loaded = await Promise.all(kept.map(async (addon) => await imported(root, addon)))

	return loaded.filter((addon) => addon !== undefined)
}

// The add-ons kit ships, then the installed ones that loaded.
function with_kit(loaded: ReadonlyArray<LoadedAddon>): ReadonlyArray<ThemeAddon> {
	return [run_board_theme_ghost_addon.ADDON, ...loaded.map(({ addon }) => addon)]
}

// The add-ons kit ships, then each of `found`'s packages that loaded.
async function load(
	found: FoundAddons = run_board_theme_names.FOUND,
): Promise<ReadonlyArray<ThemeAddon>> {
	return with_kit(await installed(found))
}

const INSTALLED = await installed()
const ADDONS = with_kit(INSTALLED)

const run_board_theme_addon_load = { ADDONS, INSTALLED, installed, load }

export { run_board_theme_addon_load }
export type { LoadedAddon }
