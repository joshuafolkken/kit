import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

// A theme add-on's boundary (`docs/board-theme-authoring.md`): its source files reach kit through one
// entry, the add-on API, and otherwise only their own directory; its tests through the API and the
// testing entry. Type imports count too: the contract they name is the API. A test may also import its
// runner and Node's own file and path modules.

const ENTRY = '@joshuafolkken/kit/theme'
const TESTING = '@joshuafolkken/kit/theme/testing'
const OWN = './'
const SOURCE_FILE = '.ts'
const TEST_FILE = '.test.ts'
const TEST_PACKAGES: ReadonlySet<string> = new Set(['vitest', 'node:fs', 'node:path'])
const SPEC = /from\s+['"]([^'"]+)['"]/gu

// The add-on's source files in `directory`, its tests left out.
function sources(directory: string): Array<string> {
	return readdirSync(directory).filter(
		(name) => name.endsWith(SOURCE_FILE) && !name.endsWith(TEST_FILE),
	)
}

// The add-on's test files in `directory`.
function tests(directory: string): Array<string> {
	return readdirSync(directory).filter((name) => name.endsWith(TEST_FILE))
}

// Every module `name` imports, type imports and re-exports alike.
function specs_of(directory: string, name: string): Array<string> {
	const source = readFileSync(path.join(directory, name), 'utf8')

	return [...source.matchAll(SPEC)]
		.map((match) => match[1])
		.filter((spec): spec is string => spec !== undefined)
}

// Whether a source file may import `spec`: the add-on API, or a file of its own directory.
function is_allowed(spec: string): boolean {
	return spec === ENTRY || (spec.startsWith(OWN) && !spec.includes('/', OWN.length))
}

// Whether a test may import `spec`: what a source file may, the testing entry, its runner and Node's
// file and path modules.
function is_test_allowed(spec: string): boolean {
	return is_allowed(spec) || spec === TESTING || TEST_PACKAGES.has(spec)
}

// The imports of `name` that cross the boundary, none where it keeps it.
function crossings(directory: string, name: string): Array<string> {
	const is_kept = name.endsWith(TEST_FILE) ? is_test_allowed : is_allowed

	return specs_of(directory, name).filter((spec) => !is_kept(spec))
}

const run_board_theme_addon_boundary = { crossings, sources, tests }

export { run_board_theme_addon_boundary }
