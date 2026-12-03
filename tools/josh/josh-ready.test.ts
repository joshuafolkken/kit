import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { hook_bundle_stamp } from '#scripts/build/hook-bundle-stamp'
import { launch_timing } from '#scripts/lane/launch-timing'
import { bundle_rebuild_lock } from '#tools/hooks/bundle-rebuild-lock'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { josh_compile_cache } from './josh-compile-cache'
import {
	FAILED_NOTICE,
	launch,
	launch_target,
	STILL_STALE_NOTICE,
	type Rebuild,
} from './josh-ready'

// The launch would otherwise enable Node's compile cache for the test process itself.
vi.mock(import('./josh-compile-cache'), () => ({
	josh_compile_cache: {
		cache_root: vi.fn<(directory: string) => string>(),
		enable: vi.fn(),
		enable_hooks: vi.fn(),
		HOOK_CACHE_NAME: 'kit-hook-compile',
	},
}))

const INPUT = 'source.ts'
const make_directory = temporary_directory('suite')
const OUTPUT = 'josh.js'
const SOURCE = 'export const value = 1'
const EDITED_SOURCE = 'export const value = 2'
const FAILURE = 7
const root = make_directory('josh-ready-')
const original_argv = process.argv
const MANIFEST = 'package.json'
const MANIFEST_CONTENT = '{"type":"module"}'
const BUNDLE = 'dist/josh.js'
const ENTRY = 'scripts/josh/josh.ts'
const SPACED_ARGUMENT = 'argument with spaces'
const OTHER_BUILD_MS = 250
const COMMANDS = 'dist/commands'

function write_bundle(directory: string, source: string): void {
	const sources = new Map([
		[INPUT, Buffer.from(source)],
		[MANIFEST, Buffer.from(MANIFEST_CONTENT)],
	])
	const stamp = hook_bundle_stamp.stamp_text(sources, [OUTPUT])

	mkdirSync(directory, { recursive: true })
	writeFileSync(path.join(directory, OUTPUT), '')
	writeFileSync(path.join(directory, hook_bundle_stamp.STAMP_NAME), stamp)
}

beforeEach(() => {
	mkdirSync(root, { recursive: true })
	writeFileSync(path.join(root, INPUT), SOURCE)
	writeFileSync(path.join(root, MANIFEST), MANIFEST_CONTENT)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
	// Every stale-dist case sets the handed-over rebuild time; each case starts without one.
	launch_timing.clear()
})

afterEach(() => {
	process.argv = original_argv
	process.exitCode = undefined
	vi.restoreAllMocks()
	rmSync(root, { recursive: true, force: true })
})

// Include the manifest, as the shared hook check requires every toolchain input.
function ready_bundles(source: string = SOURCE): void {
	for (const directory of [path.join(root, 'dist'), path.join(root, COMMANDS)]) {
		write_bundle(directory, source)
	}
}

function failing_build(): void {
	throw new Error('build failed')
}

// What `pnpm build` leaves after the edit: bundles stamped with the edited source.
function edited_build(): void {
	ready_bundles(EDITED_SOURCE)
}

describe('josh startup with a fresh dist (ac-2bac80a6)', () => {
	it('selects dist without rebuilding when both dispatcher and command bundles are fresh', async () => {
		const rebuild = vi.fn<Rebuild>()

		ready_bundles()

		await expect(launch_target(root, rebuild)).resolves.toBe(path.join(root, BUNDLE))
		expect(rebuild).not.toHaveBeenCalled()
	})
})

describe('josh startup with a stale dist (ac-05c27eab, ac-d8bcc144)', () => {
	it('rebuilds after a recorded input changes, then selects the new dist', async () => {
		const rebuild = vi.fn<Rebuild>(edited_build)
		const lock = bundle_rebuild_lock.lock_path(path.join(root, COMMANDS))

		ready_bundles()
		writeFileSync(path.join(root, INPUT), EDITED_SOURCE)

		await expect(launch_target(root, rebuild)).resolves.toBe(path.join(root, BUNDLE))
		expect(rebuild).toHaveBeenCalledExactlyOnceWith(root)
		expect(bundle_rebuild_lock.claim(lock)).toBe(true)
	})

	it('runs the source, never the old bundle, when the source is edited again during the build', async () => {
		ready_bundles()
		writeFileSync(path.join(root, INPUT), EDITED_SOURCE)

		const target = await launch_target(root, () => {
			edited_build()
			writeFileSync(path.join(root, INPUT), 'export const value = 3')
		})

		expect(target).toBe(path.join(root, ENTRY))
		expect(console.error).toHaveBeenCalledWith(STILL_STALE_NOTICE)
	})
})

// joshuafolkken/kit#7828: the launcher times its rebuild for the command it launches.
describe('josh startup — the rebuild time handed to the command', () => {
	it('hands over how long the rebuild took', async () => {
		ready_bundles()
		writeFileSync(path.join(root, INPUT), EDITED_SOURCE)

		await launch_target(root, edited_build)

		expect(launch_timing.rebuild_ms()).toBeGreaterThanOrEqual(0)
	})

	it('hands over no rebuild time where the dist was fresh', async () => {
		ready_bundles()

		await launch_target(root, vi.fn<Rebuild>())

		expect(launch_timing.rebuild_ms()).toBeUndefined()
	})
})

// joshuafolkken/kit#9369: tsx is a package Node resolves, with no `.bin` shim: a work tree under
// `.claude/worktrees/` has no `node_modules` of its own, and Node finds the checkout's above it.
function install_build(build_source: string): void {
	const loader = path.join(root, 'node_modules/tsx')
	const build = path.join(root, 'scripts/build/build.ts')

	mkdirSync(loader, { recursive: true })
	mkdirSync(path.dirname(build), { recursive: true })
	writeFileSync(path.join(loader, MANIFEST), '{"name":"tsx","main":"index.js"}')
	writeFileSync(path.join(loader, 'index.js'), '')
	writeFileSync(build, build_source)
}

describe('josh rebuild through the resolved tsx', () => {
	it('runs the build with no .bin shim', async () => {
		install_build("import { writeFileSync } from 'node:fs'\nwriteFileSync('built', '')")

		await launch_target(root)

		expect(existsSync(path.join(root, 'built'))).toBe(true)
	})
})

describe('josh startup when the rebuild fails', () => {
	it.each(['dist/inputs.json', BUNDLE, 'dist/commands/inputs.json', 'dist/commands/josh.js'])(
		'falls back to source when %s is missing and the rebuild fails',
		async (missing) => {
			ready_bundles()
			rmSync(path.join(root, missing))

			await expect(launch_target(root, failing_build)).resolves.toBe(path.join(root, ENTRY))
			expect(console.error).toHaveBeenCalledWith(FAILED_NOTICE)
		},
	)

	it('falls back to source before the first build when the build fails', async () => {
		await expect(launch_target(root, failing_build)).resolves.toBe(path.join(root, ENTRY))
	})

	it('treats a non-zero exit of the checkout build as a failed rebuild', async () => {
		install_build('process.exit(3)')

		await expect(launch_target(root)).resolves.toBe(path.join(root, ENTRY))
		expect(console.error).toHaveBeenCalledWith(FAILED_NOTICE)
	})
})

// Another launch's build, holding the lock until it ends — with fresh bundles when it succeeds.
async function build_elsewhere(lock: string, is_successful: boolean): Promise<void> {
	await sleep(OTHER_BUILD_MS)
	if (is_successful) ready_bundles()
	bundle_rebuild_lock.release(lock)
}

async function launch_beside_other_build(
	is_successful: boolean,
	rebuild: Rebuild,
): Promise<string> {
	const lock = bundle_rebuild_lock.lock_path(path.join(root, COMMANDS))

	mkdirSync(path.dirname(lock), { recursive: true })
	writeFileSync(lock, '')
	const [target] = await Promise.all([
		launch_target(root, rebuild),
		build_elsewhere(lock, is_successful),
	])

	return target
}

describe('josh startup while another launch rebuilds', () => {
	it('waits for the lock holder and uses the dist it built', async () => {
		const rebuild = vi.fn<Rebuild>()

		await expect(launch_beside_other_build(true, rebuild)).resolves.toBe(path.join(root, BUNDLE))
		expect(rebuild).not.toHaveBeenCalled()
	})

	it('runs the source without building again when the lock holder build failed', async () => {
		const rebuild = vi.fn<Rebuild>()

		await expect(launch_beside_other_build(false, rebuild)).resolves.toBe(path.join(root, ENTRY))
		expect(rebuild).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith(STILL_STALE_NOTICE)
	})
})

describe('josh startup execution', () => {
	it.each([BUNDLE, ENTRY])('forwards argv and the exit code through %s', async (target) => {
		if (target.endsWith('.js')) ready_bundles()
		const entry = path.join(root, target)

		mkdirSync(path.dirname(entry), { recursive: true })
		writeFileSync(
			path.join(path.dirname(entry), 'dependency.ts'),
			`export const code = ${String(FAILURE)}`,
		)
		const source = target.endsWith('.ts')
			? "import { code } from './dependency'; process.exitCode = code"
			: `process.exitCode = ${String(FAILURE)}`

		writeFileSync(entry, source)
		process.argv = [process.execPath, 'launcher', 'help', SPACED_ARGUMENT]
		await launch(root, failing_build)

		expect(process.argv).toStrictEqual([process.execPath, entry, 'help', SPACED_ARGUMENT])
		expect(process.exitCode).toBe(FAILURE)
	})

	it.each([
		[BUNDLE, true],
		[ENTRY, false],
	])('enables the compile cache for %s: %s', async (target, is_enabled) => {
		if (target.endsWith('.js')) ready_bundles()
		const entry = path.join(root, target)

		mkdirSync(path.dirname(entry), { recursive: true })
		writeFileSync(entry, '')
		process.argv = [process.execPath, 'launcher']
		const { enable } = vi.mocked(josh_compile_cache)

		enable.mockClear()
		await launch(root, failing_build)

		expect(enable.mock.calls).toStrictEqual(is_enabled ? [[root]] : [])
	})
})
