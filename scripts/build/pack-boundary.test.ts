import { execFileSync } from 'node:child_process'
import {
	copyFileSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	readlinkSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { COMMAND_MAP } from '#scripts/josh/josh-command-map'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { HOOK_BUNDLES, STAGING_PREFIX } from './build-hooks'
import { library_paths, PUBLIC_LIBRARIES } from './build-library'
import { COMMANDS_TEST_PREFIX, DISPATCH_TEST_PREFIX } from './distribution-scratch-fixture'
import { hook_bundle_stamp } from './hook-bundle-stamp'
import { import_closure, SCRIPTS_DIR } from './import-closure-fixture'

const make_directory = temporary_directory()
const make_suite_directory = temporary_directory('suite')

// The pack boundary (joshuafolkken/kit#1997): the published npm package and the `kit` plugin must
// carry what a consumer runs — every distributed command's entry script and its static import
// closure — and none of what only serves kit's own development: everything under `tools/`, the
// `evals/` data and `docs/maintainers/eval.md`. The list is read from an actual `pnpm pack --dry-run`,
// so a boundary that stops holding is caught here rather than shipping. `--config.ignore-scripts=true`
// skips the prepack build and its network range check; neither changes which files the `files` field
// selects.
//
// The boundary is a directory (joshuafolkken/kit#4149): kit-only code lives in `tools/`, so `files`
// names `scripts` whole and never excludes a file under it one by one.

const REPO_ROOT = path.dirname(SCRIPTS_DIR)

// Kit-only code and data: nothing under these may reach the published package.
const EXCLUDED_PREFIXES = ['tools/', 'evals/']
const EXCLUDED_FILES = new Set(['docs/maintainers/eval.md'])
// A per-file exclusion under `scripts/` — what the directory boundary replaces. The generic
// test-support patterns (`!**/*.test.ts` and the rest) are not under it.
const SCRIPTS_EXCLUSION_PREFIX = '!scripts/'
const { VERIFIED_NAME } = hook_bundle_stamp
const SHIPPED_HOOK = 'stop-guard.js'
const MANIFEST_NAME = 'package.json'
const SCRATCH_PREFIXES = [STAGING_PREFIX, COMMANDS_TEST_PREFIX, DISPATCH_TEST_PREFIX]

interface PackageManifest {
	files?: Array<string>
}

// Runtime entries a consumer reaches by file path rather than by a static import
// (joshuafolkken/kit#2899): `init` writes `fix-gh-packages.ts` into the consumer's `prepare`, and the lane
// supervisor spawns its CLI, the lane broker its request reread, `run:board` its gathering worker,
// `lane:open` its eslint warm-up, `scratch:run` its resolve hook by URL and the upgrade command its
// peer-floor raise. The hook sources (the Codex adapter's fallback included) are
// seeded from `HOOK_BUNDLES`.
const CONSUMER_TESTS = [
	'scripts/gate/change-scope-action.integration.test.ts',
	'scripts/gate/path-glob.test.ts',
	'scripts/gate/toolchain-inputs.consumer.test.ts',
]
const PATH_LAUNCHED_ENTRIES = [
	'scripts/gate/change-scope-action.ts',
	...CONSUMER_TESTS,
	'scripts/gh/fix-gh-packages.ts',
	'scripts/lane/lane-session-reread-main.ts',
	'scripts/lane/openai-lane-supervisor-entry.ts',
	'scripts/lint/eslint-memory.js',
	'scripts/lint/eslint-warm-cli.ts',
	'scripts/registry-migration/migrate-cli.ts',
	'scripts/run/board/run-board-gather-worker.ts',
	// The worker's rounds, which its entry loads by a dynamic `import()` after its first timing mark — an
	// import the static walk does not follow (`import-closure.ts`).
	'scripts/run/board/run-board-gather-loop.ts',
	// The board's sound preparer thread, and its loop and host, which its entry loads by a dynamic `import()`.
	'scripts/run/board/sound/run-board-sound-prepare-worker.ts',
	'scripts/run/board/sound/run-board-sound-prepare-loop.ts',
	'scripts/run/board/sound/run-board-sound-prepare-host.ts',
	// The served board's browser bundle (joshuafolkken/kit#9182): bundled by `build-board-web.ts` from
	// its entry and its sound worker's, with the stand-ins its build swaps in for Node's modules — reached
	// by no import.
	'scripts/run/board/web/run-board-web-main.ts',
	'scripts/run/board/web/run-board-web-sound-worker.ts',
	'scripts/run/board/web/run-board-web-node.ts',
	'scripts/run/board/web/run-board-web-process.ts',
	'scripts/run/board/web/run-board-web-sound-player.ts',
	'scripts/run/board/web/run-board-web-sound-store.ts',
	'scripts/run/board/web/run-board-web-style-text.ts',
	'scripts/run/board/web/run-board-web-theme-addon-load.ts',
	'scripts/run/board/web/run-board-web-theme-addon-find.ts',
	'scripts/run/handoff/run-handoff-collect-main.ts',
	'scripts/run/label/run-label-main.ts',
	'scripts/scratch/scratch-resolve-hook.mjs',
	// The upgrade's peer-floor raise, which the shell command `upgrade-shell-command.ts` builds runs by path
	// after the install (joshuafolkken/kit#9686).
	'scripts/version/peer-floor-raise-cli.ts',
]

// Shipped although no consumer entry reaches them: kit's own build and release entries, which run
// from kit's checkout (`pnpm build`, CI workflows), and the explicitly staged shared reader below.
// Every other unreachable module is kit-internal and belongs in `tools/`.
const SHIPPED_UNREACHABLE = new Set([
	'scripts/build/build-bin.ts',
	'scripts/build/build-claude-md.ts',
	'scripts/build/build-codex-hooks.ts',
	'scripts/build/build-commands.ts',
	// Bundles the served board's browser code for `build-commands.ts` (joshuafolkken/kit#9182).
	'scripts/build/build-board-web.ts',
	'scripts/build/build-hooks.ts',
	'scripts/build/build-library.ts',
	'scripts/build/build-migration.ts',
	'scripts/build/hook-bundle-stamp.ts',
	'scripts/build/build.ts',
	'scripts/build/source-location.ts',
	'scripts/managed-marker/index.ts',
	'scripts/self-sync-guard/index.ts',
	'scripts/version/index.ts',
	'scripts/version/effective-upstream.ts',
	'scripts/package/verify-optional-eslint-install.ts',
	'scripts/release/github-release.ts',
	'scripts/release/github-release-cli.ts',
	// #6514 stages the child removal plan; remove this entry when #6517 adds its consumer command.
	'scripts/epic/epic-untrack-plan.ts',
	// #6299 stages the shared reader without callers; remove this entry when #6243 or #6048 uses it.
	'scripts/review/review-gate-mode.ts',
	// #6564 stages the rate-limit classifier; remove this entry when #6614 or #6502 uses it.
	'scripts/gh/git-gh-rate-limit.ts',
	// #6528 stages the judgment launch and the trusted sources; remove these entries when #6531 uses them.
	'scripts/agent/judgment-agent-argv.ts',
	'scripts/issue/issue-sources.ts',
	// #7351 stages the josh.worker resolver; remove this entry when #7353 launches lanes through it.
	'scripts/agent/agent-worker-profile.ts',
	// #7943, #7944, #7946, #7949 and #7947 stage the PCM synth, its WAV cache, the cue definitions, the
	// transition picker and the replay rule; remove these entries when #7951 wires sound cues into run:board.
	'scripts/run/board/sound/run-board-sound-synth.ts',
	'scripts/run/board/sound/run-board-sound-wav.ts',
	'scripts/run/board/sound/run-board-sound-cues.ts',
	'scripts/run/board/sound/run-board-sound-transition.ts',
	'scripts/run/board/sound/run-board-sound-repeat.ts',
])

interface PackedEntry {
	path: string
}

interface PackReport {
	files?: Array<PackedEntry>
}

interface CommandFailure {
	stdout?: string
	stderr?: string
}

// With `--json`, pnpm writes its error to stdout rather than stderr, so a failure carries both
// streams — `Command failed` alone left the cause of a flaky run unrecorded (joshuafolkken/kit#3372).
function run_pack(cwd: string): string {
	try {
		return execFileSync('pnpm', ['pack', '--dry-run', '--json', '--config.ignore-scripts=true'], {
			cwd,
			encoding: 'utf8',
			stdio: 'pipe',
		})
	} catch (error) {
		const { stdout = '', stderr = '' } = error as CommandFailure

		throw new Error(`pnpm pack failed in ${cwd}\nstdout:\n${stdout}\nstderr:\n${stderr}`, {
			cause: error,
		})
	}
}

function packed_paths(raw: string): Set<string> {
	const parsed = JSON.parse(raw) as PackReport | Array<PackReport>
	const report = Array.isArray(parsed) ? parsed[0] : parsed

	return new Set((report?.files ?? []).map((entry) => entry.path))
}

// A tracked file deleted from the tree is not copied, nor an untracked nested repository, which the
// listing names as a directory.
function is_copyable(file: string): boolean {
	const stats = lstatSync(path.join(REPO_ROOT, file), { throwIfNoEntry: false })

	return stats !== undefined && !stats.isDirectory()
}

// A hook launch or a build in this checkout prunes the previous `dist/hooks` chunks, so a pack of
// the checkout itself fails to read a chunk it listed (joshuafolkken/kit#6168). The boundary concerns
// the sources, so it packs a copy of the tracked and unignored files, which the ignored `dist/` never
// joins.
function listed_sources(): Array<string> {
	const listing = execFileSync(
		'git',
		['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
		{ cwd: REPO_ROOT, encoding: 'utf8' },
	)

	return listing.split('\0').filter((file) => file !== '' && is_copyable(file))
}

// A tracked symlink is copied as a link, which pack skips here as it does in the checkout.
function copy_source(source: string, target: string): void {
	if (lstatSync(source).isSymbolicLink()) symlinkSync(readlinkSync(source), target)
	else copyFileSync(source, target)
}

function copy_sources(directory: string): void {
	for (const file of listed_sources()) {
		const target = path.join(directory, file)

		mkdirSync(path.dirname(target), { recursive: true })
		copy_source(path.join(REPO_ROOT, file), target)
	}
}

function packed_files(): Set<string> {
	const directory = make_suite_directory('pack-boundary-sources-')

	copy_sources(directory)

	return packed_paths(run_pack(directory))
}

const PACKED = packed_files()

function read_manifest(): PackageManifest {
	return JSON.parse(readFileSync(path.join(REPO_ROOT, MANIFEST_NAME), 'utf8')) as PackageManifest
}

// Every distributed (not kit-only) command's entry script, absolute, deduped across shared scripts.
function distributed_seeds(): Array<string> {
	const scripts = Object.values(COMMAND_MAP)
		.filter((entry) => entry.is_kit_only !== true)
		.map((entry) => entry.script)
		.filter((script): script is string => typeof script === 'string')
		.map((script) => path.join(REPO_ROOT, script))

	return [...new Set(scripts)]
}

// Every file a consumer can execute from source: the distributed commands, the bin entry, each hook
// bundle's source and the path-launched entries.
function consumer_seeds(): Array<string> {
	const sources = [
		'scripts/josh/josh.ts',
		...HOOK_BUNDLES.map((bundle) => bundle.source),
		...PATH_LAUNCHED_ENTRIES,
	]

	return [...distributed_seeds(), ...sources.map((source) => path.join(REPO_ROOT, source))]
}

// Each public library's source (its `./<name>` export). A consumer runs the library's `dist` bundle,
// never these sources, so they make a shipped module reachable but their closure need not ship.
function library_seeds(): Array<string> {
	return PUBLIC_LIBRARIES.map((name) => library_paths(name).entry_point)
}

function reachable_files(): Set<string> {
	const closure = import_closure.closure([...consumer_seeds(), ...library_seeds()])

	return new Set([...closure].map((file) => path.relative(REPO_ROOT, file)))
}

describe('the published package boundary', () => {
	const packed = PACKED

	it('packs a copy of the sources, never the dist/ a concurrent rebuild in this checkout rewrites', () => {
		expect([...packed].filter((file) => file.startsWith('dist/'))).toEqual([])
	})

	it('ships no kit-only measurement report or eval module', () => {
		const leaked = [...packed].filter(
			(file) =>
				EXCLUDED_PREFIXES.some((prefix) => file.startsWith(prefix)) || EXCLUDED_FILES.has(file),
		)

		expect(leaked).toEqual([])
	})

	it('still ships the runtime analysis the hooks, guards and cost --over rely on', () => {
		expect(packed.has('scripts/cost-runtime/cost-cli.ts')).toBe(true)
		expect([...packed].some((file) => file.startsWith('scripts/time-runtime/'))).toBe(true)
	})

	it('ships the third-party notices beside the license', () => {
		expect(packed.has('LICENSE')).toBe(true)
		expect(packed.has('THIRD-PARTY-NOTICES')).toBe(true)
	})

	it('ships both Codex project configuration files', () => {
		expect(packed.has('.codex/config.toml')).toBe(true)
		expect(packed.has('.codex/hooks.json')).toBe(true)
	})

	it('ships every consumer entry and its whole static import closure', () => {
		const missing = [...import_closure.closure(consumer_seeds())]
			.filter((file) => existsSync(file))
			.map((file) => path.relative(REPO_ROOT, file))
			.filter((relative) => !packed.has(relative))

		expect(missing).toEqual([])
	})
})

describe('a failed pnpm pack', () => {
	it('reports what pnpm printed rather than only that the command failed', () => {
		const directory = make_directory('pack-boundary-')

		expect(() => run_pack(directory)).toThrow(/stdout:\n\S[\s\S]*ERR_PNPM/u)
	})
})

// The hook cache, the build staging and the build tests' private `dist/` roots are rewritten by every
// hook launch, build and test run, so a pack that lists them races their removal (joshuafolkken/kit#4243,
// #5053). Packed from a copy of kit's `files`, so the patterns are checked without touching this
// checkout's own `dist/`.
function write_hook_scratch(directory: string): void {
	const hooks = path.join(directory, 'dist', 'hooks')

	mkdirSync(hooks, { recursive: true })

	for (const name of [SHIPPED_HOOK, VERIFIED_NAME, `${VERIFIED_NAME}.4243`]) {
		writeFileSync(path.join(hooks, name), '{}')
	}

	for (const prefix of SCRATCH_PREFIXES) {
		const scratch = path.join(directory, 'dist', `${prefix}abc123`)

		mkdirSync(scratch)
		writeFileSync(path.join(scratch, 'chunk-ABC.js'), '')
	}
}

function pack_with_hook_scratch(): Set<string> {
	const directory = make_directory('pack-boundary-scratch-')
	const package_json = { name: 'scratch', version: '0.0.0', files: read_manifest().files }

	writeFileSync(path.join(directory, MANIFEST_NAME), JSON.stringify(package_json))
	write_hook_scratch(directory)

	return packed_paths(run_pack(directory))
}

describe('the published package carries no per-machine hook scratch', () => {
	it('ships the hook bundles but not the verified-inputs cache, the build staging or the private output of the build tests', () => {
		const packed = pack_with_hook_scratch()
		const scratch = [...packed].filter(
			(file) =>
				file.includes(VERIFIED_NAME) || SCRATCH_PREFIXES.some((prefix) => file.includes(prefix)),
		)

		expect(packed.has(`dist/hooks/${SHIPPED_HOOK}`)).toBe(true)
		expect(scratch).toEqual([])
	})
})

describe('the published package carries nothing kit-internal', () => {
	const packed = PACKED

	it('ships precisely the regression tests synced into consumers', () => {
		const tests = [...packed].filter((file) => file.endsWith('.test.ts'))

		expect(new Set(tests)).toEqual(new Set(CONSUMER_TESTS))
	})

	it('ships no scripts module that no consumer entry reaches', () => {
		const reachable = reachable_files()
		const unreachable = [...packed].filter(
			(file) =>
				file.startsWith('scripts/') &&
				file.endsWith('.ts') &&
				!reachable.has(file) &&
				!SHIPPED_UNREACHABLE.has(file),
		)

		expect(unreachable).toEqual([])
	})

	it('excludes nothing under scripts/ one file at a time — kit-only code lives in tools/', () => {
		const per_file = (read_manifest().files ?? []).filter((entry) =>
			entry.startsWith(SCRIPTS_EXCLUSION_PREFIX),
		)

		expect(per_file).toEqual([])
	})

	it('ships no test snapshot or golden record', () => {
		const leaked = [...packed].filter(
			(file) => file.includes('/__snapshots__/') || /\.golden\.(?:json|txt)$/u.test(file),
		)

		expect(leaked).toEqual([])
	})
})
