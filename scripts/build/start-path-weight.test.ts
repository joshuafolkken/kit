import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { HOOK_BUNDLES, package_name } from './build-hooks'
import { import_closure, SCRIPTS_DIR } from './import-closure-fixture'

// A start path loads only what it uses (`prompts/performance.md`, its start-path section): no module a start path
// statically imports may import a heavy package — a compiler or a toolchain whose load alone costs a
// start more than the rest of its graph. `typescript` reached the board's start through the gate's
// input fingerprint (`scripts/gate/verification-inputs.ts` → `eslint/config-fingerprint.js`) until the
// constants the board needed moved to light modules. The walk is the static value-import closure
// (`scripts/lib/import-closure.ts`); a dynamic `import()` is followed only where a start runs it at once,
// by naming its module as an entry of that start.

const REPO_ROOT = path.join(SCRIPTS_DIR, '..')
// The heavy packages, in one place.
const HEAVY_PACKAGES: ReadonlySet<string> = new Set([
	'esbuild',
	'eslint',
	'prettier',
	'typescript',
	'typescript-eslint',
	'vitest',
])
// Hook entries that reach `typescript` today through the lint and review family, left out of this guard
// as known debt until their chains are cut.
const HEAVY_HOOKS: ReadonlySet<string> = new Set([
	'codex-hook-adapter',
	'format-edited',
	'stop-guard',
])
const HOOK_STARTS = HOOK_BUNDLES.filter((bundle) => !HEAVY_HOOKS.has(bundle.out)).map(
	(bundle): [string, Array<string>] => [`the ${bundle.out} hook`, [bundle.source]],
)
// Each start path and the modules it loads at once: the board's worker loads its rounds' module by a
// dynamic import as soon as it starts.
const START_PATHS: ReadonlyArray<[string, Array<string>]> = [
	['run:board', ['scripts/run/board/run-board-cli.ts']],
	[
		'the run:board worker',
		['scripts/run/board/run-board-gather-worker.ts', 'scripts/run/board/run-board-gather-loop.ts'],
	],
	['the josh launcher', ['tools/josh/josh-ready.ts']],
	['the hook launch gate', ['tools/hooks/hook-bundle-fast.ts']],
	['the hook daemon', ['tools/hooks/hook-daemon.ts']],
	...HOOK_STARTS,
]

// Each import of a heavy package the entries reach, as the chain from an entry to it.
function heavy_chains(entries: ReadonlyArray<string>): Array<string> {
	const reached = import_closure.parents(entries.map((entry) => path.join(REPO_ROOT, entry)))

	return [...reached.keys()].flatMap((file) => {
		const heavy = import_closure
			.externals_of(file)
			.map((spec) => package_name(spec))
			.filter((name) => HEAVY_PACKAGES.has(name))
		const chain = import_closure.chain(reached, file).map((step) => path.relative(REPO_ROOT, step))

		return heavy.map((name) => [...chain, name].join(' → '))
	})
}

describe('start path weight', () => {
	it.each(START_PATHS)('%s imports no heavy package', (_start, entries) => {
		expect(
			heavy_chains(entries),
			'A start path reaches a heavy package. Move what the start needs from the module that imports ' +
				'it into a light module both import, or make the use `import type` ' +
				'(prompts/performance.md, the start-path section).',
		).toStrictEqual([])
	})

	it('finds typescript behind the gate inputs, through the ESLint configuration', () => {
		expect(heavy_chains(['scripts/gate/verification-inputs.ts'])).toContain(
			'scripts/gate/verification-inputs.ts → eslint/config-fingerprint.js → typescript',
		)
	})
})
