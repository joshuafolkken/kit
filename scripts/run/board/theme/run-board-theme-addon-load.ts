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
// module (`web/run-board-web-theme-addon-load.ts`).

const { skipped_text } = run_board_theme_addon_find

function warn(package_name: string, reason: string): void {
	console.warn(skipped_text({ package_name, reason }))
}

// The module `package_name` resolves to from the project at `root`.
async function import_from(root: string, package_name: string): Promise<unknown> {
	const file = createRequire(path.join(root, 'package.json')).resolve(package_name)

	return await import(pathToFileURL(file).href)
}

function is_record(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null
}

// The add-on `found` exports, imported from `root`; none, with a warning, where it cannot be drawn.
async function imported(root: string, found: FoundAddon): Promise<ThemeAddon | undefined> {
	try {
		const module = await import_from(root, found.package_name)
		const result = run_board_theme_addon_check.checked(
			is_record(module) ? module['ADDON'] : undefined,
			found.value,
		)

		if ('addon' in result) return result.addon
		warn(found.package_name, result.reason)
	} catch (error) {
		warn(found.package_name, `it cannot be loaded (${error_text.message_of(error)})`)
	}

	return undefined
}

// The add-ons kit ships, then each of `found`'s packages that loaded, in the order found; a package
// whose value was taken is warned of and not imported.
async function load(
	found: FoundAddons = run_board_theme_names.FOUND,
): Promise<ReadonlyArray<ThemeAddon>> {
	const { root, kept, skipped } = found

	for (const skip of skipped) console.warn(skipped_text(skip))
	const loaded =
		root === undefined
			? []
			: await Promise.all(kept.map(async (addon) => await imported(root, addon)))

	return [run_board_theme_ghost_addon.ADDON, ...loaded.filter((addon) => addon !== undefined)]
}

const ADDONS = await load()

const run_board_theme_addon_load = { ADDONS, load }

export { run_board_theme_addon_load }
