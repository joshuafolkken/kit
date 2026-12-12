// The modules under `scripts/` and `tools/` nothing but their own test uses (joshuafolkken/kit#9554),
// listed by `node --import tsx tools/exports/unused-modules-cli.ts`.
//
// **A module is used when another file imports it, or names its path.** A CLI is never imported: the
// command registry, the hook build and `package.json` name it as a path string, so a path written in
// any other file keeps it. A test helper is used by the tests that import it; only the module's own
// test and fixture keep nothing, as does its mention of itself. The public `exports` and `bin` targets
// are kept as they are: a `dist/` target is built from a source the build names, and a source target
// is skipped here. A module that runs only through its own test — a guard the suite enforces — is
// listed too, so the list is read before anything on it is deleted.

import path from 'node:path'

const SOURCE_DIRECTORIES: ReadonlyArray<string> = ['scripts/', 'tools/']
const SOURCE_SUFFIX = '.ts'
const NOT_SOURCE = /(?:\.test|-fixtures?|\.d)\.ts$/u
const TEST_FILE = /\.test\.[cm]?[jt]s$|-fixtures?\.ts$/u
// A path ends on a name character, so the full stop closing a sentence stays out of it.
const PATH_MENTION = /(?:scripts|tools)\/(?:[\w-]|[./](?=[\w-]))+/gu
const FILE_NAME_MENTION = /(?<![\w./-])[\w-]+\.ts(?!\w)/gu
const MODULE_EXTENSION = /\.[cm]?[jt]s$/u
const RELATIVE_PREFIX = /^\.\//u
const OWN_TEST_SEPARATORS: ReadonlyArray<string> = ['.', '-']

interface ModuleScan {
	// Every file of the work tree, repository-relative.
	files: ReadonlyArray<string>
	// Each code file with the project files it imports, repository-relative.
	imports: ReadonlyMap<string, ReadonlyArray<string>>
	// Each file's text, where the paths it names are read from.
	texts: ReadonlyMap<string, string>
	// The `exports` and `bin` targets of `package.json`.
	public_targets: ReadonlyArray<string>
}

function is_test(file: string): boolean {
	return TEST_FILE.test(file)
}

function is_source(file: string): boolean {
	const is_scoped = SOURCE_DIRECTORIES.some((directory) => file.startsWith(directory))

	return is_scoped && file.endsWith(SOURCE_SUFFIX) && !NOT_SOURCE.test(file)
}

// A named path without its extension, so `#scripts/x/y`, `scripts/x/y.ts` and `scripts/x/y.js` agree.
function stem(mention: string): string {
	return mention.replace(MODULE_EXTENSION, '')
}

type Use = readonly [used: string, user: string]

// The paths a file names, and the sibling files it names by file name alone — a worker spawned from
// `new URL('x-worker.ts', import.meta.url)` is never imported.
function mentions_of(user: string, text: string): Array<Use> {
	const directory = path.posix.dirname(user)
	const paths = [...text.matchAll(PATH_MENTION)].map(([mention]) => mention)
	const siblings = [...text.matchAll(FILE_NAME_MENTION)].map(([name]) =>
		path.posix.join(directory, name),
	)

	return [...paths, ...siblings].map((mention) => [stem(mention), user] as const)
}

function imports_of(user: string, imported: ReadonlyArray<string>): Array<Use> {
	return imported.map((file) => [stem(file), user] as const)
}

// Each module stem with the files that import it or name its path.
function users_of(scan: ModuleScan): Map<string, Set<string>> {
	const imports = [...scan.imports].flatMap(([user, imported]) => imports_of(user, imported))
	const mentions = [...scan.texts].flatMap(([user, text]) => mentions_of(user, text))
	const users = new Map<string, Set<string>>()

	for (const [used, user] of [...imports, ...mentions]) {
		users.set(used, (users.get(used) ?? new Set<string>()).add(user))
	}

	return users
}

// The module's own test or fixture — `<stem>.test.ts`, `<stem>-<aspect>.test.ts`, `<stem>-fixture.ts`.
function is_own_test(user: string, file: string): boolean {
	const is_named_after = OWN_TEST_SEPARATORS.some((separator) =>
		user.startsWith(`${stem(file)}${separator}`),
	)

	return is_named_after && is_test(user)
}

function is_used(users: ReadonlyMap<string, ReadonlySet<string>>, file: string): boolean {
	const named = [...(users.get(stem(file)) ?? [])]

	return named.some((user) => user !== file && !is_own_test(user, file))
}

function string_leaves(value: unknown): Array<string> {
	if (typeof value === 'string') return [value.replace(RELATIVE_PREFIX, '')]
	if (typeof value !== 'object' || value === null) return []

	return Object.values(value).flatMap((entry) => string_leaves(entry))
}

// Every `exports` and `bin` target of a parsed `package.json`, repository-relative.
function package_targets(manifest: unknown): Array<string> {
	if (typeof manifest !== 'object' || manifest === null) return []
	const fields = new Map(Object.entries(manifest))

	return [...string_leaves(fields.get('exports')), ...string_leaves(fields.get('bin'))]
}

// The unused modules of the scan, sorted.
function find(scan: ModuleScan): Array<string> {
	const users = users_of(scan)
	const public_files = new Set(scan.public_targets)

	return scan.files
		.filter((file) => is_source(file) && !public_files.has(file) && !is_used(users, file))
		.toSorted((left, right) => left.localeCompare(right))
}

const unused_modules = { find, package_targets }

export type { ModuleScan }
export { unused_modules }
