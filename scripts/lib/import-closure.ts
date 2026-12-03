import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// The static value-import closure walker (joshuafolkken/kit#1997). The distribution guards walk it
// from `import-closure-fixture.ts`, and `rule-value-runs.ts` versions its stored run counts by the
// closure's content (joshuafolkken/kit#7134), and `start-path-weight.test.ts` holds the start paths
// clear of the heavy packages through it. It resolves `#scripts/*`, `#tools/*`, `#eslint/*` and
// relative specifiers; run from `dist/`, `import.meta.url` names this source file
// (`scripts/build/source-location.ts`), so it walks the shipped sources.
//
// Static imports only. A whole-statement `import type` is erased before it runs, and a dynamic
// `import()` is a sanctioned escape hatch, so neither belongs to the closure this walks.

const SCRIPTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
// The kit-only sibling of `scripts/`, which `package.json` `files` does not ship.
const TOOLS_DIR = path.join(SCRIPTS_DIR, '..', 'tools')
// The shipped ESLint configuration, plain JavaScript: its specifiers carry their own extension.
const ESLINT_DIR = path.join(SCRIPTS_DIR, '..', 'eslint')
const ALIAS_DIRECTORIES: ReadonlyArray<readonly [string, string]> = [
	['#scripts/', SCRIPTS_DIR],
	['#tools/', TOOLS_DIR],
	['#eslint/', ESLINT_DIR],
]
const JAVASCRIPT_FILE = /\.[cm]?js$/u

// A TypeScript specifier names its file without the extension; a JavaScript one names it whole.
function source_file(base: string): string {
	return JAVASCRIPT_FILE.test(base) ? base : `${base}.ts`
}

// Every module a static value-import in `source` names. Whole-statement `import type` lines are
// dropped first; a mixed `{ value, type X }` import still loads its module at runtime, so keeping its
// specifier is correct. `export … from` re-exports load their module too, so they count.
function value_import_specs(source: string): Array<string> {
	const runtime = source.replaceAll(/import\s+type\s+[^\n]*/gu, '')

	return [...runtime.matchAll(/from\s+['"]([^'"]+)['"]/gu)]
		.map((match) => match[1])
		.filter((spec): spec is string => spec !== undefined)
}

// A bare specifier resolved to a source file inside `scripts/`, `tools/` or `eslint/`, or undefined
// for an external package.
function resolve_spec(spec: string, from_file: string): string | undefined {
	const aliased = ALIAS_DIRECTORIES.find(([alias]) => spec.startsWith(alias))

	if (aliased !== undefined) {
		return source_file(path.join(aliased[1], spec.slice(aliased[0].length)))
	}

	if (spec.startsWith('.')) return source_file(path.resolve(path.dirname(from_file), spec))

	return undefined
}

function value_specs_of(file: string): Array<string> {
	if (!existsSync(file) || statSync(file).isDirectory()) return []

	return value_import_specs(readFileSync(file, 'utf8'))
}

// The scripts-local files one file statically value-imports, external packages dropped.
function imports_of(file: string): Array<string> {
	return value_specs_of(file)
		.map((spec) => resolve_spec(spec, file))
		.filter((resolved): resolved is string => resolved !== undefined)
}

// The specifiers one file statically value-imports that the walk does not follow: packages, `node:`
// built-ins and the `#` aliases it does not resolve (`#eslint/*`).
function externals_of(file: string): Array<string> {
	return value_specs_of(file).filter((spec) => resolve_spec(spec, file) === undefined)
}

// Every file the seeds reach, breadth-first, each with the file that first imported it (undefined
// for a seed); the chain from a seed to any file is read back through it (`chain`).
function parents(seeds: ReadonlyArray<string>): Map<string, string | undefined> {
	const reached = new Map<string, string | undefined>()
	const queue: Array<[string, string | undefined]> = seeds.map((seed) => [seed, undefined])

	for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
		const [file, parent] = next

		if (reached.has(file)) {
			continue
		}

		reached.set(file, parent)
		queue.push(...imports_of(file).map((child): [string, string] => [child, file]))
	}

	return reached
}

// The full static value-import closure, walked breadth-first from every seed file.
function closure(seeds: ReadonlyArray<string>): Set<string> {
	return new Set(parents(seeds).keys())
}

// The files from a seed to `file` along `parents`, the seed first.
function chain(reached: ReadonlyMap<string, string | undefined>, file: string): Array<string> {
	const files: Array<string> = []

	for (let at: string | undefined = file; at !== undefined; at = reached.get(at)) files.unshift(at)

	return files
}

const import_closure = { chain, closure, externals_of, imports_of, parents }

export { import_closure, SCRIPTS_DIR, TOOLS_DIR }
