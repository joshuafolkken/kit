import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Where each public library's source and build live, with no build tool imported: the board's host reads
// it at run time to hand a theme add-on the running kit's entries (`run-board-theme-addon-host.ts`),
// where `build-library.ts`'s rollup, a development dependency, is not installed.

const PACKAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// Every public library `pnpm build` bundles — each one a `./<name>` export in package.json.
const PUBLIC_LIBRARIES: ReadonlyArray<string> = [
	'version',
	'config-merge',
	'managed-marker',
	'self-sync-guard',
	'security-audit-provision',
	'security-audit-cache',
	'theme',
	'theme/testing',
]
// A library whose source is an existing module rather than `scripts/<name>/index.ts`, relative to
// `scripts/` — the module's exports are the public surface, so no re-export directory is kept.
const LIBRARY_ENTRIES: Readonly<Record<string, string>> = {
	'security-audit-provision': 'security/security-audit-provision-logic.ts',
	'security-audit-cache': 'security/security-audit-cache.ts',
	// A theme add-on's API and its tests' entry (`docs/board-theme-authoring.md`).
	theme: 'run/board/theme/addon/run-board-theme-addon-api.ts',
	'theme/testing': 'run/board/theme/addon/run-board-theme-addon-testing.ts',
}

interface LibraryPaths {
	entry_point: string
	outfile: string
	dts_file: string
}

// Resolve the source entry and compiled outputs for a public library named `<name>`: source at
// `scripts/<name>/index.ts` (or its `LIBRARY_ENTRIES` module), bundled to `dist/<name>/index.{js,d.ts}` (mirrors the `./<name>`
// package.json export). Shared by every per-library build script so the layout is single-sourced.
function library_paths(name: string): LibraryPaths {
	const output_directory = path.join(PACKAGE_DIR, 'dist', name)
	const entry = LIBRARY_ENTRIES[name] ?? path.join(name, 'index.ts')

	return {
		entry_point: path.join(PACKAGE_DIR, 'scripts', entry),
		outfile: path.join(output_directory, 'index.js'),
		dts_file: path.join(output_directory, 'index.d.ts'),
	}
}

export type { LibraryPaths }
export { library_paths, PUBLIC_LIBRARIES }
