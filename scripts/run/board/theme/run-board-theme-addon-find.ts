import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

// The theme add-on packages a project installs, found by name alone — no add-on is imported here, so the
// names table (`run-board-theme-names.ts`) lists their values for the usage and help without loading a
// theme (joshuafolkken/kit#9522). A package is the project itself or one of its `dependencies` or
// `devDependencies`, named `josh-theme-<name>` or `@<scope>/josh-theme-<name>`; its theme value is
// `<name>`. The project is
// the nearest `package.json` from the working directory, or the directory `JOSH_BOARD_THEME_ROOT` names.
// The browser's bundle, which has no installed packages, stands in for this module
// (`web/run-board-web-theme-addon-find.ts`).

const ROOT_ENV = 'JOSH_BOARD_THEME_ROOT'
const MANIFEST = 'package.json'
const PACKAGE_NAME = /^(?:@[^/]+\/)?josh-theme-([a-z0-9][a-z0-9._-]*)$/u
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies'] as const

// An add-on package found: its name and the theme value its name gives.
interface FoundAddon {
	package_name: string
	value: string
}

// A package left out, and why, in the words of its warning (`skipped_text`).
interface SkippedAddon {
	package_name: string
	reason: string
}

// The project's add-on packages: those kept, in the order found, and those whose value was taken.
interface FoundAddons {
	root: string | undefined
	kept: ReadonlyArray<FoundAddon>
	skipped: ReadonlyArray<SkippedAddon>
}

// The nearest directory from `from` up that holds a `package.json`; none at the filesystem's root.
function nearest_root(from: string): string | undefined {
	const parent = path.dirname(from)

	if (existsSync(path.join(from, MANIFEST))) return from

	return parent === from ? undefined : nearest_root(parent)
}

function root_of(): string | undefined {
	return process.env[ROOT_ENV] ?? nearest_root(process.cwd())
}

function is_record(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// The dependency names `manifest` declares, `dependencies` first.
function dependency_names(manifest: unknown): Array<string> {
	if (!is_record(manifest)) return []

	return DEPENDENCY_FIELDS.flatMap((field) => {
		const declared = manifest[field]

		return is_record(declared) ? Object.keys(declared) : []
	})
}

// The project's own name, where `manifest` names one: an add-on's own repository finds itself, so its
// author runs `run:board --theme <value>` there, the import resolving through the package's `exports`.
function own_name(manifest: unknown): Array<string> {
	const name = is_record(manifest) ? manifest['name'] : undefined

	return typeof name === 'string' ? [name] : []
}

// The add-on packages among `manifest`'s own name, then its dependencies, each with the value its name
// gives.
function addons_in(manifest: unknown): Array<FoundAddon> {
	return [...new Set([...own_name(manifest), ...dependency_names(manifest)])]
		.map((package_name) => ({ package_name, value: PACKAGE_NAME.exec(package_name)?.[1] }))
		.filter((found): found is FoundAddon => found.value !== undefined)
}

// Why `found` cannot take its value: kit's own theme, or a package found before it; none when it can.
function taken_reason(
	found: FoundAddon,
	kit_values: ReadonlySet<string>,
	earlier: ReadonlyMap<string, string>,
): string | undefined {
	if (kit_values.has(found.value)) return `the theme "${found.value}" is kit's own`
	const first = earlier.get(found.value)

	return first === undefined ? undefined : `the theme "${found.value}" is taken by ${first}`
}

// `found` split by value: kit's own themes win, then the first package found.
function kept_of(
	found: ReadonlyArray<FoundAddon>,
	kit_values: ReadonlyArray<string>,
): Omit<FoundAddons, 'root'> {
	const kit = new Set(kit_values)
	const earlier = new Map<string, string>()
	const skipped: Array<SkippedAddon> = []

	for (const addon of found) {
		const reason = taken_reason(addon, kit, earlier)

		if (reason === undefined) earlier.set(addon.value, addon.package_name)
		else skipped.push({ package_name: addon.package_name, reason })
	}

	const kept = found.filter((addon) => earlier.get(addon.value) === addon.package_name)

	return { kept, skipped }
}

// The manifest at `root`, parsed; none where it cannot be read or parsed.
function manifest_at(root: string): unknown {
	try {
		return JSON.parse(readFileSync(path.join(root, MANIFEST), 'utf8'))
	} catch {
		return undefined
	}
}

// The add-on packages of the project at `root` (by default the one found from the working directory),
// split against kit's own theme values.
function find(kit_values: ReadonlyArray<string>, root = root_of()): FoundAddons {
	const found = root === undefined ? [] : addons_in(manifest_at(root))

	return { root, ...kept_of(found, kit_values) }
}

// The warning a package left out is told by.
function skipped_text({ package_name, reason }: SkippedAddon): string {
	return `run:board: skipped theme add-on ${package_name}: ${reason}`
}

const run_board_theme_addon_find = { ROOT_ENV, addons_in, find, nearest_root, skipped_text }

export { run_board_theme_addon_find }
export type { FoundAddon, FoundAddons, SkippedAddon }
