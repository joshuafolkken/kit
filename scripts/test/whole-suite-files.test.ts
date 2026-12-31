import path from 'node:path'
import { build } from 'esbuild'
import { describe, expect, it } from 'vitest'
import { unit_setup_files } from './unit-setup-files'
import { whole_suite_files } from './whole-suite-files'

// joshuafolkken/kit#4465: `vitest related` runs every test when a file it is given is one the config
// imports — static or dynamic, as Vite's bundling config loader follows both — or one a worker's setup
// files import. Each such file has to be one `josh test:related` names, so the widening prints its
// reason. The network guard is left out: it is global setup, whose imports narrow as any module does.
const MAIN_CONFIG = 'vitest.config.ts'
const WORKER_SETUP: ReadonlyArray<string> = [
	...unit_setup_files.STATE_GUARD,
	...unit_setup_files.WORKER_GUARDS,
	...unit_setup_files.READ_RECORDER,
]
const LANE_COUNT_FILES: ReadonlyArray<string> = [
	'scripts/test/unit-lane-count.ts',
	'scripts/discovery/git-directory.ts',
	'scripts/issue/issue-number-shape.ts',
	'scripts/josh/durable-state-root.ts',
	'scripts/lane/lane-paths.ts',
	'scripts/lane/lane-state-record.ts',
]

async function import_graph(entries: ReadonlyArray<string>): Promise<Array<string>> {
	const result = await build({
		entryPoints: [...entries],
		bundle: true,
		write: false,
		outdir: 'unused',
		platform: 'node',
		format: 'esm',
		packages: 'external',
		metafile: true,
		logLevel: 'silent',
	})

	return Object.keys(result.metafile.inputs).map((file) => path.normalize(file))
}

function unnamed(files: ReadonlyArray<string>): Array<string> {
	return files.filter((file) => !whole_suite_files.WHOLE_SUITE_FILES.has(file))
}

describe('whole_suite_files.is_unit_runtime_package', () => {
	it.each([
		['typescript', true],
		['@typescript/typescript6', true],
		['@vitest/expect', true],
		['@typescript/other', false],
	])('reads %s as %s', (name, expected) => {
		expect(whole_suite_files.is_unit_runtime_package(name)).toBe(expected)
	})
})

describe('whole_suite_files — every file vitest widens the whole suite on', () => {
	it('names every module the main vitest config imports', async () => {
		expect(unnamed(await import_graph([MAIN_CONFIG]))).toEqual([])
	})

	it('names every module a worker setup file imports', async () => {
		expect(unnamed(await import_graph(WORKER_SETUP))).toEqual([])
	})

	it('keeps the unit file reporter and the ledger out of the config imports', async () => {
		const graph = await import_graph([MAIN_CONFIG])

		expect(graph).not.toContain(path.normalize('tools/test/unit-file-reporter.ts'))
		expect(graph).not.toContain(path.normalize('scripts/lane/lane-ledger.ts'))
		expect(graph).not.toContain(path.normalize('scripts/lane/lane-ledger-write.ts'))
	})

	// joshuafolkken/kit#4572: the config reads the run markers alone, so the often-changed bounds of the
	// worker share stay out of every test's dependencies.
	it('keeps the worker share out of the config imports', async () => {
		const graph = await import_graph([MAIN_CONFIG])

		expect(graph).not.toContain(path.normalize('scripts/test/unit-worker-share.ts'))
	})

	// joshuafolkken/kit#7254: the config counts the lanes in a child process, so the lane reading and
	// what it imports stay out of every test's dependencies — and a change to one narrows to its tests.
	it.each(LANE_COUNT_FILES)(
		'keeps %s out of the config imports and the whole suite',
		async (file) => {
			const graph = await import_graph([MAIN_CONFIG])

			expect(graph).not.toContain(path.normalize(file))
			expect(whole_suite_files.WHOLE_SUITE_FILES.has(path.normalize(file))).toBe(false)
		},
	)

	it('names the network guard itself', () => {
		expect(whole_suite_files.WHOLE_SUITE_FILES).toContain(
			path.normalize(String(unit_setup_files.NETWORK_GUARD[0])),
		)
	})
})
