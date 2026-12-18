import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { hook_bundle_stamp } from '#scripts/build/hook-bundle-stamp'
import { ESLINT_CACHE_FILE } from '#scripts/josh/josh-command-types'
import { buffered_process } from '#scripts/lib/buffered-process'
import { KIT_PACKAGE_NAME } from '#scripts/version/kit-descriptor'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_install } from './lane-install'
import { worktree_seed } from './worktree-seed'

const make_directory = temporary_directory('suite')

// joshuafolkken/kit#9255: a producer's worktree is warmed from the main checkout the way a lane is.
// joshuafolkken/kit#9335: and installed and built, so `run:board --serve` finds its bundle.

const scratch = make_directory('worktree-seed-test-')
// Git resolves a checkout to its real path, and ESLint keys cache entries by that spelling.
const MAIN = path.join(realpathSync(scratch), 'main')
const WORKTREE = path.join(MAIN, '.claude', 'worktrees', 'agent-test')
const SOURCE_FILE = path.join('scripts', 'a.ts')
const TSX_BIN = path.join(WORKTREE, 'node_modules', '.bin', 'tsx')
const FAILED_EXIT = 1
const INSTALL_ERROR = 'ERR_PNPM_LOCKFILE'
const BUILD_ERROR = 'sh: tsx: command not found'

function git(...arguments_: Array<string>): void {
	execFileSync('git', arguments_, { cwd: MAIN, stdio: 'ignore' })
}

function open_main_with_worktree(): void {
	mkdirSync(MAIN, { recursive: true })
	git('init', '-q', '-b', 'main')
	git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init')
	git('worktree', 'add', '-q', WORKTREE)
}

// The install and the build are stubbed: a real one would install kit into the scratch worktree.
function stub_preparation(
	install_ok = true,
	build_exit: number | undefined = 0,
): {
	install: ReturnType<typeof vi.fn>
	build: ReturnType<typeof vi.fn>
} {
	const install = vi
		.spyOn(lane_install, 'install_dependencies')
		.mockResolvedValue({ is_installed: install_ok, output: install_ok ? '' : INSTALL_ERROR })
	const build = vi.spyOn(buffered_process, 'run_buffered_process').mockResolvedValue({
		output: BUILD_ERROR,
		exit_code: build_exit,
		elapsed_ms: 0,
	})

	return { install, build }
}

async function outcome_of(root: string): Promise<string> {
	const result = await worktree_seed.seed_worktree(root)

	return result.outcome
}

open_main_with_worktree()

beforeEach(() => {
	vi.restoreAllMocks()
})

describe('seeding a producer worktree', () => {
	it('copies the main eslint cache into the worktree and rebases its keys', async () => {
		stub_preparation()
		writeFileSync(
			path.join(MAIN, ESLINT_CACHE_FILE),
			JSON.stringify([path.join(MAIN, SOURCE_FILE)]),
		)

		expect(await outcome_of(WORKTREE)).toBe('prepared')

		const copied = readFileSync(path.join(WORKTREE, ESLINT_CACHE_FILE), 'utf8')

		expect(copied).toContain(path.join(WORKTREE, SOURCE_FILE))
		expect(copied).not.toContain(path.join(MAIN, SOURCE_FILE))
	})
})

describe('preparing a producer worktree', () => {
	it('installs with the lane install and then builds in the worktree', async () => {
		const { install, build } = stub_preparation()

		await worktree_seed.seed_worktree(WORKTREE)

		expect(install).toHaveBeenCalledWith(WORKTREE)
		expect(build).toHaveBeenCalledWith(['build'], expect.objectContaining({ cwd: WORKTREE }))
	})

	it('leaves a worktree with tsx and a fresh dist alone', async () => {
		const { install, build } = stub_preparation()

		mkdirSync(path.dirname(TSX_BIN), { recursive: true })
		writeFileSync(TSX_BIN, '')
		vi.spyOn(hook_bundle_stamp, 'is_josh_fresh').mockReturnValue(true)

		expect(await outcome_of(WORKTREE)).toBe('ready')
		expect(install).not.toHaveBeenCalled()
		expect(build).not.toHaveBeenCalled()
	})

	it('leaves the worktree usable when the main checkout has no cache', async () => {
		stub_preparation()
		await worktree_seed.seed_worktree(WORKTREE)

		expect(existsSync(path.join(WORKTREE, '.cspellcache'))).toBe(false)
	})

	it('does nothing in the main checkout itself', async () => {
		const { install } = stub_preparation()

		expect(await outcome_of(MAIN)).toBe('not-a-linked-worktree')
		expect(install).not.toHaveBeenCalled()
	})
})

describe('a stale producer worktree', () => {
	it('installs and builds again when tsx is present but dist is stale', async () => {
		const { install, build } = stub_preparation()

		mkdirSync(path.dirname(TSX_BIN), { recursive: true })
		writeFileSync(TSX_BIN, '')
		vi.spyOn(hook_bundle_stamp, 'is_josh_fresh').mockReturnValue(false)

		expect(await outcome_of(WORKTREE)).toBe('prepared')
		expect(install).toHaveBeenCalledWith(WORKTREE)
		expect(build).toHaveBeenCalledWith(['build'], expect.objectContaining({ cwd: WORKTREE }))
	})
})

// joshuafolkken/kit#9945: a consumer of kit installs only; `pnpm build` there builds its own app.
const CONSUMER = path.join(MAIN, '.claude', 'worktrees', 'agent-consumer')
const CONSUMER_JOSH_BIN = path.join(CONSUMER, 'node_modules', '.bin', 'josh')

git('worktree', 'add', '-q', '--detach', CONSUMER)
writeFileSync(
	path.join(CONSUMER, 'package.json'),
	JSON.stringify({ name: 'consumer', devDependencies: { [KIT_PACKAGE_NAME]: '^1.0.0' } }),
)

describe('a consumer worktree', () => {
	it('installs without building when it has no node_modules', async () => {
		const { install, build } = stub_preparation()

		const result = await worktree_seed.seed_worktree(CONSUMER)

		expect(result.outcome).toBe('installed')
		expect(worktree_seed.report_lines(result)).toEqual([
			expect.stringContaining('a kit consumer builds no dist'),
		])
		expect(install).toHaveBeenCalledWith(CONSUMER)
		expect(build).not.toHaveBeenCalled()
	})

	it('leaves a consumer worktree with its local josh bin alone', async () => {
		const { install } = stub_preparation()

		mkdirSync(path.dirname(CONSUMER_JOSH_BIN), { recursive: true })
		writeFileSync(CONSUMER_JOSH_BIN, '')

		expect(await outcome_of(CONSUMER)).toBe('ready')
		expect(install).not.toHaveBeenCalled()
	})
})

describe('a failed preparation', () => {
	it('reports a failed install without throwing or building', async () => {
		const { build } = stub_preparation(false)

		expect(await worktree_seed.seed_worktree(WORKTREE)).toEqual({
			outcome: 'install-failed',
			output: INSTALL_ERROR,
		})
		expect(build).not.toHaveBeenCalled()
	})

	it('reports a failed build with its output', async () => {
		stub_preparation(true, FAILED_EXIT)

		const result = await worktree_seed.seed_worktree(WORKTREE)

		expect(result.outcome).toBe('build-failed')
		expect(worktree_seed.report_lines(result)).toEqual([
			expect.stringContaining('the build failed'),
			BUILD_ERROR,
		])
	})
})
