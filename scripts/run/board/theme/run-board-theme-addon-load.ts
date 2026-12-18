import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { error_text } from '#scripts/lib/error-message'
import { run_board_theme_addon_check } from './run-board-theme-addon-check'
import { run_board_theme_addon_code, type InstalledAddon } from './run-board-theme-addon-code'
import {
	run_board_theme_addon_find,
	type FoundAddon,
	type FoundAddons,
} from './run-board-theme-addon-find'
import { run_board_theme_addon_host } from './run-board-theme-addon-host'
import { run_board_theme_names } from './run-board-theme-names'

// The theme add-ons kit draws, loaded once by this module's top-level await, so every module that
// imports it — the theme definitions and the host's factories — reads them at load, before the board's
// first frame: each installed add-on package the names table found (`run-board-theme-addon-find.ts`),
// imported from the project that installs it. A package that cannot
// be imported or whose `ADDON` this kit cannot draw is skipped with a warning on stderr, and the board
// runs without it. The browser's bundle, whose format holds no top-level await, stands in for this
// module (`web/run-board-web-theme-addon-load.ts`); `run:board:build` bundles the installed add-ons
// this module loads into it (`run-board-build-main.ts`).

const { skipped_text } = run_board_theme_addon_find

// An installed add-on package that loaded: its name, the file it was imported from — the one the
// browser's bundle imports it by — and the add-on it exports, with the digest of that file's code.
interface LoadedAddon {
	package_name: string
	file: string
	addon: InstalledAddon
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

// Every name kit holds and every found add-on's value, to the value it names: what an add-on's display
// name may not be, but for its own value.
function taken_of(found: FoundAddons): ReadonlyMap<string, string> {
	return new Map<string, string>([
		...run_board_theme_names.KIT_NAMES,
		...found.kept.map(({ value }): [string, string] => [value, value]),
	])
}

// The add-on `found` exports, imported from its project; none, with a warning, where it cannot be drawn.
async function imported(
	found: FoundAddon,
	taken: ReadonlyMap<string, string>,
): Promise<LoadedAddon | undefined> {
	const { package_name } = found

	try {
		const file = file_of(found.root, package_name)
		const module: unknown = await import(pathToFileURL(file).href)
		const result = run_board_theme_addon_check.checked(
			is_record(module) ? module['ADDON'] : undefined,
			found.value,
			taken,
		)

		if ('addon' in result) {
			return { package_name, file, addon: run_board_theme_addon_code.with_code(result.addon, file) }
		}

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
	const { kept, skipped } = found

	for (const skip of skipped) console.warn(skipped_text(skip))
	const taken = taken_of(found)
	const loaded = await Promise.all(kept.map(async (addon) => await imported(addon, taken)))

	return loaded.filter((addon) => addon !== undefined)
}

// The add-ons of the installed packages that loaded.
function addons_of(loaded: ReadonlyArray<LoadedAddon>): ReadonlyArray<InstalledAddon> {
	return loaded.map(({ addon }) => addon)
}

// Each of `found`'s packages that loaded.
async function load(
	found: FoundAddons = run_board_theme_names.FOUND,
): Promise<ReadonlyArray<InstalledAddon>> {
	return addons_of(await installed(found))
}

run_board_theme_addon_host.register()
const INSTALLED = await installed()
const ADDONS = addons_of(INSTALLED)

const run_board_theme_addon_load = { ADDONS, INSTALLED, load }

export { run_board_theme_addon_load }
export type { LoadedAddon }
