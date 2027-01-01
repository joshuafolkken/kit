import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { COMMAND_MAP } from '#scripts/josh/josh-command-map'
import { josh_in_process } from '#scripts/josh/josh-in-process'
import { josh_logic } from '#scripts/josh/josh-logic'
import { run_board_worker_entry } from '#scripts/run/board/run-board-worker-entry'
import { run_board_sound_prepare_thread } from '#scripts/run/board/sound/run-board-sound-prepare-thread'
import { run_board_sound_sources } from '#scripts/run/board/sound/run-board-sound-sources'
import { cost_audit_read_pool } from '#tools/cost-audit/cost-audit-read-pool'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeAll, describe, expect, it } from 'vitest'
import { build_commands, built_scripts, bundled_scripts } from './build-commands'
import { bundle_flag } from './bundle-flag'
import { COMMANDS_TEST_PREFIX } from './distribution-scratch-fixture'
import { hook_bundle_stamp } from './hook-bundle-stamp'
import { SCRIPTS_DIR } from './import-closure-fixture'

const BUILD_TIMEOUT = 60_000
const PACKAGE_DIR = path.join(SCRIPTS_DIR, '..')
const DIST_DIR = path.join(PACKAGE_DIR, 'dist')
const DOC_SECTION_SCRIPT = 'scripts/document/document-section-main.ts'
const SECTION_ARGUMENTS = ['CLAUDE.md', 'Communication']
const SECTION_HEADING = '## Communication'
const CHUNK_PREFIX = 'chunk-'
// A run-time read of the variable the build replaces with a constant (`bundle-flag.ts`) — the define's
// own key may still ride along as a string, never as a comparison.
const BUNDLED_READ = /process\.env(?:\.JOSH_BUNDLED|\[["']JOSH_BUNDLED["']\])\s*===/u

// A private directory at the same depth as `dist/commands`, so a module that finds the package from
// its own `import.meta.url` resolves the same root, and a `pnpm build` running beside this suite never
// empties the directory under it.
mkdirSync(DIST_DIR, { recursive: true })
const out_directory = temporary_directory('suite')(path.join(DIST_DIR, COMMANDS_TEST_PREFIX))

beforeAll(async () => {
	await build_commands(out_directory)
}, BUILD_TIMEOUT)

// Every built JavaScript file's text.
function built_texts(): Array<string> {
	const bundles = readdirSync(out_directory).filter((name) => name.endsWith('.js'))

	return bundles.map((name) => readFileSync(path.join(out_directory, name), 'utf8'))
}

// A static or dynamic import of `name` or a file of it, left for Node to resolve, as esbuild writes
// one: a statement at a line's start, or an `import()` call — never a comment an inlined package carries.
function bare_import(name: string): RegExp {
	const specifier = `"${name}(?:/[^"]*)?"`

	return new RegExp(
		String.raw`^(?:import|export)\b[^\n]*from ?${specifier}|\bimport\(${specifier}\)`,
		'mu',
	)
}

function bundle_of(script: string): string {
	const name = path.basename(josh_in_process.bundled_script_path(PACKAGE_DIR, script))

	return path.join(out_directory, name)
}

const config_directory = temporary_directory()

const SKYNET_ASK = { id: 'skynet', theme: 'skynet' }

// The first move — a production's start, a digest mismatch, or its idle — the built preparer at
// `bundle` tells, run as a thread on this code's sources digest over an empty store and given `asks`
// as it starts (one theme by default); the thread is ended there.
async function first_move(
	bundle: string,
	asks: ReadonlyArray<unknown> = [SKYNET_ASK],
): Promise<unknown> {
	const worker = new Worker(pathToFileURL(bundle), {
		workerData: { digest: run_board_sound_sources.digest() },
		env: { ...process.env, CLAUDE_CONFIG_DIR: config_directory('josh-built-preparer-') },
	})

	for (const ask of asks) worker.postMessage(ask)
	const move = await new Promise<unknown>((resolve, reject) => {
		worker.on('message', (value: Record<string, unknown>) => {
			if ('event' in value || 'mismatch' in value || 'idle' in value) resolve(value)
		})
		worker.on('error', reject)
	})

	await worker.terminate()

	return move
}

// Launched the way `dist/josh.js` launches it (`josh-in-process.ts`): `argv[1]` names the source
// script, whose location the bundle keeps, and the bundle itself is imported.
const DISPATCH_LIKE = 'await import(process.argv.splice(2, 1)[0])'

function run_node(
	script: string,
	arguments_: ReadonlyArray<string>,
): { status: SpawnSyncReturns<string>['status']; stdout: string } {
	const launch = [path.join(PACKAGE_DIR, script), pathToFileURL(bundle_of(script)).href]

	return spawnSync('node', ['--input-type=module', '-e', DISPATCH_LIKE, ...launch, ...arguments_], {
		cwd: PACKAGE_DIR,
		encoding: 'utf8',
	})
}

describe('build_commands — the pre-built doc:section', () => {
	it('records command sources for the shared freshness check', () => {
		expect(hook_bundle_stamp.is_fresh(out_directory, PACKAGE_DIR)).toBe(true)
	})
	it('lists the browser bundle among the stamped outputs', () => {
		const stamp = readFileSync(path.join(out_directory, hook_bundle_stamp.STAMP_NAME), 'utf8')

		expect(stamp).toContain('run-board-web.js')
	})
	it('bundles doc:section', () => {
		expect(bundled_scripts()).toContain(DOC_SECTION_SCRIPT)
	})

	it('prints the section under plain node, with no TypeScript loader', () => {
		const result = run_node(DOC_SECTION_SCRIPT, SECTION_ARGUMENTS)

		expect(result.status).toBe(0)
		expect(result.stdout.startsWith(SECTION_HEADING)).toBe(true)
	})
})

const COMMAND_SCRIPTS = Object.values(COMMAND_MAP).flatMap((entry) => entry.script ?? [])

describe('every script command is pre-built', () => {
	it('prints completion names under plain node without a TypeScript loader', () => {
		const result = run_node('scripts/josh/josh-completion.ts', ['--names'])

		expect(result.status).toBe(0)
		expect(result.stdout).toBe(`${josh_logic.all_command_names().join('\n')}\n`)
	})

	it('bundles the script of every command in the map', () => {
		expect(new Set(bundled_scripts())).toStrictEqual(new Set(COMMAND_SCRIPTS))
	})

	it('names each bundle once, so no two commands write the same output file', () => {
		const outputs = built_scripts().map((script) =>
			josh_in_process.bundled_script_path(PACKAGE_DIR, script),
		)

		expect(new Set(outputs).size).toBe(outputs.length)
	})

	it('moves the code the commands share into chunks beside them', () => {
		const chunks = readdirSync(out_directory).filter((name) => name.startsWith(CHUNK_PREFIX))

		expect(chunks.length).toBeGreaterThan(0)
	})
})

// joshuafolkken/kit#8757: the cost audit's transcript readers start from their own bundle.
describe('the cost audit read worker is pre-built', () => {
	it('builds the read worker beside the commands and loads it under plain node', () => {
		const bundle = bundle_of(cost_audit_read_pool.WORKER_SCRIPT)
		const result = spawnSync('node', [bundle], { cwd: PACKAGE_DIR, encoding: 'utf8' })

		expect(existsSync(bundle)).toBe(true)
		expect(result.status).toBe(0)
	})
})

// joshuafolkken/kit#8344: the live board's worker thread starts from its own bundle.
describe('the live board worker is pre-built', () => {
	it('builds the live board worker beside the commands', () => {
		expect(existsSync(bundle_of(run_board_worker_entry.WORKER_SCRIPT))).toBe(true)
	})

	it('loads the built worker under plain node, with no TypeScript loader', () => {
		const result = spawnSync('node', [bundle_of(run_board_worker_entry.WORKER_SCRIPT)], {
			cwd: PACKAGE_DIR,
			encoding: 'utf8',
		})

		expect(result.status).toBe(0)
	})

	// The sound preparer's thread a consumer's board starts: a load failure there would only leave every
	// showing silent.
	it('builds the sound preparer beside the commands and loads it under plain node', () => {
		const bundle = bundle_of(run_board_sound_prepare_thread.WORKER_SCRIPT)
		const result = spawnSync('node', [bundle], { cwd: PACKAGE_DIR, encoding: 'utf8' })

		expect(existsSync(bundle)).toBe(true)
		expect([result.status, result.stderr]).toStrictEqual([0, ''])
	})

	// A consumer's board uses its preparer only where both name sounds by one sources digest: the built
	// thread, given the digest this code computes, starts its first production rather than a mismatch.
	it('runs the built sound preparer as a thread on the board’s sources digest', async () => {
		const first = await first_move(bundle_of(run_board_sound_prepare_thread.WORKER_SCRIPT))

		expect(first).toMatchObject({ event: 'start' })
	})

	// No sweep: a thread asked nothing prepares nothing — its first move is its idle.
	it('idles at once, preparing nothing, where the board asks nothing', async () => {
		const first = await first_move(bundle_of(run_board_sound_prepare_thread.WORKER_SCRIPT), [])

		expect(first).toMatchObject({ idle: true })
	})

	it('reads as bundled inside the build, and as source here', () => {
		expect(built_texts().some((text) => BUNDLED_READ.test(text))).toBe(false)
		expect(bundle_flag.is_bundled()).toBe(false)
	})
})

// The light dependencies are inlined as the hooks' are (`build-hooks.ts` → `dependency_boundary`), so
// a command's start loads no graph of theirs from node_modules; the heavy ones stay runtime imports.
describe('the command bundles inline the light dependencies', () => {
	it.each(['execa', 'zod', 'semver', 'js-yaml'])('imports no bare %s', (name) => {
		const bare = bare_import(name)

		expect(built_texts().filter((text) => bare.test(text))).toStrictEqual([])
	})

	it('keeps the compiler API package a bare runtime import', () => {
		const bare = bare_import('@typescript/typescript6')

		expect(built_texts().some((text) => bare.test(text))).toBe(true)
	})

	it('imports no bare typescript, whose version 7 exports no compiler API', () => {
		const bare = bare_import('typescript')

		expect(built_texts().filter((text) => bare.test(text))).toStrictEqual([])
	})

	it('leaves no dynamic require an inlined package cannot make in an ES module', () => {
		expect(built_texts().filter((text) => text.includes('Dynamic require of'))).toStrictEqual([])
	})
})
