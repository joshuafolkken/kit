import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { repo_discovery } from '#scripts/discovery/repo-discovery'

// The theme add-on packages a project installs, found by name alone — no add-on is imported here, so the
// names table (`run-board-theme-names.ts`) lists their values for the usage and help without loading a
// theme (joshuafolkken/kit#9522). A package is the project itself or one of its `dependencies` or
// `devDependencies`, named `josh-theme-<name>` or `@<scope>/josh-theme-<name>`; its theme value is
// `<name>`. The project is
// the nearest `package.json` from the working directory, or the directory `JOSH_BOARD_THEME_ROOT` names.
// Each `josh-theme-*` directory beside the project — beside its main checkout, in a git worktree — is
// then read the same way, as a project of its own: theme repositories checked out beside a project are
// found without installing them, and a theme repository sees the themes beside it.
// The browser's bundle, which has no installed packages, stands in for this module
// (`web/run-board-web-theme-addon-find.ts`).

const ROOT_ENV = 'JOSH_BOARD_THEME_ROOT'
const MANIFEST = 'package.json'
const PACKAGE_NAME = /^(?:@[^/]+\/)?josh-theme-([a-z0-9][a-z0-9._-]*)$/u
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies'] as const
const THEME_DIRECTORY_PREFIX = 'josh-theme-'

// An add-on package found: its name, the theme value its name gives, and the project it is imported from.
interface FoundAddon {
	package_name: string
	value: string
	root: string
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

// The directory `JOSH_BOARD_THEME_ROOT` names, read against the working directory so the loader's
// `createRequire` takes it; a blank value is no value (`docs/environment-variables.md`), so the nearest
// project up from the working directory then.
function root_of(): string | undefined {
	const given = process.env[ROOT_ENV] ?? ''

	return given === '' ? nearest_root(process.cwd()) : path.resolve(given)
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
// gives, imported from `root`, the project `manifest` belongs to.
function addons_in(manifest: unknown, root: string): Array<FoundAddon> {
	return [...new Set([...own_name(manifest), ...dependency_names(manifest)])]
		.map((package_name) => ({ package_name, value: PACKAGE_NAME.exec(package_name)?.[1], root }))
		.filter((found): found is FoundAddon => found.value !== undefined)
}

// The manifest at `root`, parsed; none where it cannot be read or parsed.
function manifest_at(root: string): unknown {
	try {
		return JSON.parse(readFileSync(path.join(root, MANIFEST), 'utf8'))
	} catch {
		return undefined
	}
}

// The `josh-theme-*` directories beside `root`'s main checkout — a git worktree sees what its main
// checkout sees — by name, the checkout itself left out; none where its parent cannot be read.
function sibling_roots(root: string): Array<string> {
	const own = path.resolve(repo_discovery.main_worktree(root))
	const parent = path.dirname(own)

	try {
		return readdirSync(parent, { withFileTypes: true })
			.filter((entry) => entry.isDirectory() && entry.name.startsWith(THEME_DIRECTORY_PREFIX))
			.map((entry) => path.join(parent, entry.name))
			.filter((sibling) => sibling !== own)
			.toSorted((left, right) => left.localeCompare(right))
	} catch {
		return []
	}
}

// `directory` with its links followed; itself where it does not exist.
function real(directory: string): string {
	try {
		return realpathSync(directory)
	} catch {
		return directory
	}
}

// The directory `found` is: its project where it is the project itself, else the project's install of it.
function package_directory(found: FoundAddon): string {
	const is_own = own_name(manifest_at(found.root)).includes(found.package_name)

	return real(is_own ? found.root : path.join(found.root, 'node_modules', found.package_name))
}

// `found` with each package directory once, the first kept: a theme repository beside kit that a
// project also installs is one package.
function distinct(found: ReadonlyArray<FoundAddon>): Array<FoundAddon> {
	const seen = new Set<string>()

	return found.filter((addon) => {
		const directory = package_directory(addon)
		const is_first = !seen.has(directory)

		seen.add(directory)

		return is_first
	})
}

// Why `value` is kit's: one of its own theme values, or an alias of one (joshuafolkken/kit#9621); none
// when kit does not name it.
function kit_reason(value: string, kit_names: ReadonlyMap<string, string>): string | undefined {
	const theme = kit_names.get(value)

	if (theme === undefined) return undefined

	return theme === value
		? `the theme "${value}" is kit's own`
		: `the theme "${value}" is kit's alias for "${theme}"`
}

// Why `found` cannot take its value: a name kit's, or a package found before it; none when it can.
function taken_reason(
	found: FoundAddon,
	kit_names: ReadonlyMap<string, string>,
	earlier: ReadonlyMap<string, string>,
): string | undefined {
	const first = earlier.get(found.value)
	const taken = first === undefined ? undefined : `the theme "${found.value}" is taken by ${first}`

	return kit_reason(found.value, kit_names) ?? taken
}

// `found` split by value: kit's own names win, then the first package found.
function kept_of(
	found: ReadonlyArray<FoundAddon>,
	kit: ReadonlyMap<string, string>,
): Omit<FoundAddons, 'root'> {
	const earlier = new Map<string, string>()
	const kept: Array<FoundAddon> = []
	const skipped: Array<SkippedAddon> = []

	for (const addon of found) {
		const reason = taken_reason(addon, kit, earlier)

		if (reason === undefined) {
			earlier.set(addon.value, addon.package_name)
			kept.push(addon)
		} else skipped.push({ package_name: addon.package_name, reason })
	}

	return { kept, skipped }
}

// The add-on packages of the project at `root`, then of each theme repository beside it.
function addons_under(root: string): Array<FoundAddon> {
	return [root, ...sibling_roots(root)].flatMap((project) =>
		addons_in(manifest_at(project), project),
	)
}

// The add-on packages of the project at `root` (by default the one found from the working directory),
// split against kit's own names: each theme value and alias, to the theme value it names.
function find(kit_names: ReadonlyMap<string, string>, root = root_of()): FoundAddons {
	const found = root === undefined ? [] : distinct(addons_under(root))

	return { root, ...kept_of(found, kit_names) }
}

// The warning a package left out is told by.
function skipped_text({ package_name, reason }: SkippedAddon): string {
	return `run:board: skipped theme add-on ${package_name}: ${reason}`
}

const run_board_theme_addon_find = { ROOT_ENV, addons_in, find, nearest_root, skipped_text }

export { run_board_theme_addon_find }
export type { FoundAddon, FoundAddons, SkippedAddon }
