import { readFileSync } from 'node:fs'
import path from 'node:path'
import { INLINED_PACKAGES, package_name } from '#scripts/build/build-hooks'
import { PACKAGE_JSON } from '#scripts/lib/package-manifest'
import { run_board_serve_xterm } from '#scripts/run/board/serve/run-board-serve-xterm'
import { z } from 'zod'
import { notices_entry } from './notices-entry'
import { notices_graph, type Closure, type Installed, type PlatformPackage } from './notices-graph'

// The third-party notices kit ships at its root (`THIRD-PARTY-NOTICES`): every package installed
// with kit or beside it as a peer, whatever of it is inlined into `dist/` or sent to a browser, each
// with the license and notice files it ships. Read from the installed packages only, sorted, with no
// time and no absolute path, so the file changes only when the dependencies do.

const NOTICES_FILE = 'THIRD-PARTY-NOTICES'
// The licenses the owner accepted for a package kit installs or has installed beside it but never
// ships in a bundle, beyond those it may ship (`SHIPPED_LICENSES`): the decisions are in
// `docs/maintainers/publishing.md` → "License decisions". `notices.test.ts` fails on any other, so a new
// one is the owner's decision before it is added here.
const INSTALLED_LICENSES: ReadonlySet<string> = new Set([
	'BlueOak-1.0.0',
	'CC-BY-4.0',
	'CC0-1.0',
	'LGPL-3.0-only',
])
const SORT_LOCALE = 'en'
const SEPARATOR_WIDTH = 80
const SEPARATOR = '='.repeat(SEPARATOR_WIDTH)
const SECTION_BREAK = `\n\n${SEPARATOR}\n`
const REASONS = {
	dependency: 'dependency (installed with the package)',
	peer: 'peer dependency (installed beside the package)',
	inlined: 'inlined into dist/commands and dist/hooks',
	browser: 'sent to the browser by run:board --serve',
} as const
const DEPENDENCY_MAP = z.record(z.string(), z.string()).optional()
const ROOT_SCHEMA = z.object({
	name: z.string(),
	dependencies: DEPENDENCY_MAP,
	optionalDependencies: DEPENDENCY_MAP,
	peerDependencies: DEPENDENCY_MAP,
})

type Root = z.infer<typeof ROOT_SCHEMA>

interface Entry {
	found: Installed
	reasons: Array<string>
}

interface Listing {
	name: string
	entries: Array<Entry>
	platform: Array<PlatformPackage>
}

// The package sets an entry's reasons are read from.
interface Sets {
	dependency: Closure
	peer: Closure
	inlined: ReadonlySet<string>
	browser: ReadonlySet<string>
}

function read_root(root_directory: string): Root {
	const text = readFileSync(path.join(root_directory, PACKAGE_JSON), 'utf8')

	return ROOT_SCHEMA.parse(JSON.parse(text))
}

// The packages whose files the served board sends as they are installed (`run-board-serve-xterm.ts`).
function served_packages(): Set<string> {
	return new Set(run_board_serve_xterm.FILES.map((file) => package_name(file.module)))
}

// The packages those of `names` the manifest depends on reach; `notices.test.ts` holds every shipped
// package to being one of them.
function reach(root_directory: string, root: Root, names: Iterable<string>): ReadonlySet<string> {
	const ranges = new Map(Object.entries({ ...root.dependencies, ...root.optionalDependencies }))
	const roots = Object.fromEntries(
		[...names].flatMap((name) => {
			const range = ranges.get(name)

			return range === undefined ? [] : [[name, range]]
		}),
	)

	return new Set(notices_graph.walk(root_directory, roots).installed.keys())
}

// `bundled` is `name@version` of each package the browser bundle carries (`notices-browser.ts`).
function gather_sets(root_directory: string, root: Root, bundled: ReadonlySet<string>): Sets {
	const installed = { ...root.dependencies, ...root.optionalDependencies }
	const served = reach(root_directory, root, served_packages())

	return {
		dependency: notices_graph.walk(root_directory, installed),
		peer: notices_graph.walk(root_directory, { ...root.peerDependencies }),
		inlined: reach(root_directory, root, INLINED_PACKAGES),
		browser: new Set([...served, ...bundled]),
	}
}

function reasons_of(key: string, sets: Sets): Array<string> {
	const listed = sets.dependency.installed.has(key) ? REASONS.dependency : REASONS.peer
	const shipped = [
		...(sets.inlined.has(key) ? [REASONS.inlined] : []),
		...(sets.browser.has(key) ? [REASONS.browser] : []),
	]

	return [listed, ...shipped]
}

function by_name_then_version(left: Installed, right: Installed): number {
	const by_name = left.manifest.name.localeCompare(right.manifest.name, SORT_LOCALE)

	return by_name === 0
		? left.manifest.version.localeCompare(right.manifest.version, SORT_LOCALE)
		: by_name
}

function platform_of(sets: Sets): Array<PlatformPackage> {
	const all = new Map([...sets.peer.platform, ...sets.dependency.platform])

	return [...all.values()].toSorted((left, right) =>
		left.name.localeCompare(right.name, SORT_LOCALE),
	)
}

// Every package listed, with why, in the file's order; `bundled` as `gather_sets` reads it.
function gather(root_directory: string, bundled: ReadonlySet<string>): Listing {
	const root = read_root(root_directory)
	const sets = gather_sets(root_directory, root, bundled)
	const all = new Map([...sets.peer.installed, ...sets.dependency.installed])
	const entries = [...all.values()].toSorted(by_name_then_version).map((found) => {
		return { found, reasons: reasons_of(notices_graph.key_of(found.manifest), sets) }
	})

	return { name: root.name, entries, platform: platform_of(sets) }
}

function preamble(name: string): string {
	return [
		`THIRD-PARTY NOTICES for ${name}`,
		'',
		`The third-party packages ${name} depends on or includes, each followed by the license and`,
		'notice files the package itself ships, reproduced as found. Each entry says why it is listed:',
		`- ${REASONS.dependency}: a dependency, or a dependency of one;`,
		`- ${REASONS.peer}: a peer dependency, or a dependency of one;`,
		`- ${REASONS.inlined}: its code is bundled into those files;`,
		`- ${REASONS.browser}: its code is bundled into or served to the browser.`,
		'',
		'Generated by `pnpm josh notices` from the installed packages; do not edit by hand.',
	].join('\n')
}

function platform_section(platform: ReadonlyArray<PlatformPackage>): string {
	const lines = platform.map(
		(entry) => `${entry.name}@${entry.range} (optional dependency of ${entry.parent})`,
	)

	return [
		'Platform-specific packages',
		'',
		'Optional dependencies installed only on a matching operating system or CPU. Their license and',
		'notice files are not read here, so this list is the same on every machine.',
		'',
		...lines,
	].join('\n')
}

// The file's whole text.
function render(listing: Listing): string {
	const sections = [
		preamble(listing.name),
		...listing.entries.map((entry) => notices_entry.render(entry.found, entry.reasons)),
		platform_section(listing.platform),
	]

	return `${sections.join(SECTION_BREAK)}\n`
}

const notices = {
	NOTICES_FILE,
	INSTALLED_LICENSES,
	REASONS,
	gather,
	render,
}

export type { Entry, Listing }
export { notices }
