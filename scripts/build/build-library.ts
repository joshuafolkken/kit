#!/usr/bin/env tsx
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { rollup, type Plugin } from 'rollup'
import { dts } from 'rollup-plugin-dts'
import { library_paths, type LibraryPaths } from './library-entries'

const PACKAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SCRIPTS_IMPORT_PREFIX = '#scripts/'

// Bundle a library to a single runtime `.js`. `packages: 'external'` keeps bare dependencies
// (js-yaml, execa, zod, …) as runtime imports the consumer resolves from kit's own node_modules,
// while kit's internal `#scripts/*` graph is inlined — so a consumer can keep the library external
// and avoid bundling kit's whole transitive graph.
async function build_library_js(entry_point: string, outfile: string): Promise<void> {
	await build({
		entryPoints: [entry_point],
		outfile,
		bundle: true,
		platform: 'node',
		format: 'esm',
		target: 'node22',
		packages: 'external',
	})
}

// rollup resolves bare specifiers and relative paths, but not kit's `#scripts/*` subpath imports
// (declared in package.json `imports`). Map them to absolute source so rollup-plugin-dts follows
// and inlines their types instead of leaving an unresolvable `#scripts/*` import in the output.
function resolve_scripts_imports(): Plugin {
	return {
		name: 'resolve-scripts-imports',
		resolveId(source: string): string | undefined {
			if (!source.startsWith(SCRIPTS_IMPORT_PREFIX)) return undefined
			const relative = source.slice(SCRIPTS_IMPORT_PREFIX.length)

			return path.join(PACKAGE_DIR, 'scripts', `${relative}.ts`)
		},
	}
}

// Emit a single self-contained `index.d.ts` with no `#scripts/*` references, so a NodeNext
// consumer type-checks against the compiled output without bundling or extensionless-import errors.
async function build_library_dts(entry_point: string, dts_file: string): Promise<void> {
	const bundle = await rollup({
		input: entry_point,
		plugins: [resolve_scripts_imports(), dts()],
	})

	await bundle.write({ file: dts_file, format: 'es' })
	await bundle.close()
}

async function build_library(name: string): Promise<LibraryPaths> {
	const paths = library_paths(name)

	await Promise.all([
		build_library_js(paths.entry_point, paths.outfile),
		build_library_dts(paths.entry_point, paths.dts_file),
	])

	return paths
}

export { build_library }

export { PUBLIC_LIBRARIES, type LibraryPaths, library_paths } from './library-entries'
