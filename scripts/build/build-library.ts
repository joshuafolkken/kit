#!/usr/bin/env tsx
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rollup, type Plugin } from 'rollup'
import { dts } from 'rollup-plugin-dts'
import { esm_bundle } from './esm-bundle'
import { library_paths, type LibraryPaths } from './library-entries'

const PACKAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SCRIPTS_IMPORT_PREFIX = '#scripts/'
const NODE_BUILTIN = /^node:/u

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
		// Node's built-ins stay imports in the declarations. Named here, rollup no longer warns that it
		// could not resolve each one before treating it as external, which it printed on every build; any
		// other unresolved import still warns.
		external: [NODE_BUILTIN],
		plugins: [resolve_scripts_imports(), dts()],
	})

	await bundle.write({ file: dts_file, format: 'es' })
	await bundle.close()
}

async function build_library(name: string): Promise<LibraryPaths> {
	const paths = library_paths(name)

	await Promise.all([
		// kit's internal `#scripts/*` graph is inlined, bare dependencies stay runtime imports.
		esm_bundle.bundle(paths.entry_point, paths.outfile),
		build_library_dts(paths.entry_point, paths.dts_file),
	])

	return paths
}

export { build_library }

export { PUBLIC_LIBRARIES, type LibraryPaths, library_paths } from './library-entries'
