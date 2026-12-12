import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { import_graph } from '#scripts/lint/import-graph'
import { test_pinned_reach } from '#scripts/test/test-pinned-reach'
import { unused_modules, type ModuleScan } from './unused-modules'

// Prints the modules nothing but a test uses (`unused-modules.ts`); a measurement, so it always exits 0.

const MANIFEST = 'package.json'
const ENCODING = 'utf8'

async function imports_of(root: string): Promise<Map<string, ReadonlyArray<string>>> {
	const graph = await import_graph.create(root)
	if (graph === undefined) throw new Error('no typescript or tsconfig.json at the root')
	const universe = await test_pinned_reach.code_universe()

	return new Map(
		universe.map((file) => [
			path.relative(root, file),
			graph.imports(file).map((target) => path.relative(root, target)),
		]),
	)
}

async function scan_of(root: string): Promise<ModuleScan> {
	const listed = await test_pinned_reach.work_tree_files()
	// A listed submodule or a deleted file has no text to read.
	const files = listed.filter((file) => existsSync(file) && statSync(file).isFile())
	const texts = new Map(files.map((file) => [file, readFileSync(file, ENCODING)]))
	const manifest: unknown = JSON.parse(readFileSync(path.join(root, MANIFEST), ENCODING))

	return {
		files,
		imports: await imports_of(root),
		texts,
		public_targets: unused_modules.package_targets(manifest),
	}
}

async function main(): Promise<void> {
	const unused = unused_modules.find(await scan_of(process.cwd()))
	const listed = unused.map((file) => `  ${file}\n`).join('')

	process.stdout.write(`${String(unused.length)} unused module(s)\n${listed}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
