import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { USAGE_ERROR_EXIT_CODE } from '#scripts/josh/josh-composite-arguments'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { git_command } from './git-command'
import { git_worktree } from './git-worktree'

vi.mock('./git-command', () => ({
	git_command: { branch: vi.fn(), get_default_branch: vi.fn(), repository_root: vi.fn() },
}))
vi.mock('./git-worktree', () => ({ git_worktree: { is_linked: vi.fn() } }))

const { git_remove } = await import('./git-remove')

const SUCCESS = 0
const FAILURE = 1
const OUTSIDE = 'outside this worktree'
const OUTSIDE_FILE = 'outside.ts'
const LINK = 'link.ts'
const FEATURE = 'feature'
const GIT_METADATA = 'git metadata'
const DEFAULT_BRANCH = 'the default branch'
const REFUSES = 'refuses %s'
const GIT_CONFIG = [
	'-c',
	'user.name=test',
	'-c',
	'user.email=test@example.com',
	'-c',
	'commit.gpgsign=false',
	'-c',
	'core.hooksPath=/dev/null',
]

const make_directory = temporary_directory()
const fixture = { base: '', worktree: '' }

function git(...argv: ReadonlyArray<string>): string {
	return execFileSync('git', [...GIT_CONFIG, ...argv], { cwd: fixture.worktree, encoding: 'utf8' })
}

function file_in(directory: string, name: string): string {
	const file = path.join(directory, name)

	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, 'x')

	return file
}

function link_to(target: string, directory: string): string {
	const link = path.join(directory, LINK)

	symlinkSync(target, link)

	return link
}

function arrange(linked: boolean, branch = FEATURE): void {
	vi.mocked(git_worktree.is_linked).mockResolvedValue(linked)
	vi.mocked(git_command.branch).mockResolvedValue(branch)
	vi.mocked(git_command.get_default_branch).mockResolvedValue('main')
	vi.mocked(git_command.repository_root).mockResolvedValue(fixture.worktree)
}

function error_output(): string {
	return vi
		.mocked(console.error)
		.mock.calls.map((call) => String(call[0]))
		.join('\n')
}

// A repository with one committed file and one untracked file under `src/`.
function seeded(): ReadonlyArray<string> {
	git('init', '-q')
	const tracked = file_in(fixture.worktree, 'src/tracked.ts')

	git('add', '-A')
	git('commit', '-q', '-m', 'seed')

	return [tracked, file_in(fixture.worktree, 'src/untracked.ts')]
}

beforeEach(() => {
	fixture.base = make_directory('git-remove-')
	fixture.worktree = path.join(fixture.base, 'worktree')
	mkdirSync(fixture.worktree)
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.clearAllMocks()
})

describe('git_remove.run — a file in its own worktree', () => {
	it('unlinks a tracked and an untracked file, and the checkpoint stage carries the deletion', async () => {
		const [tracked = '', untracked = ''] = seeded()

		arrange(true)

		await expect(git_remove.run([tracked])).resolves.toBe(SUCCESS)
		await expect(git_remove.run([untracked])).resolves.toBe(SUCCESS)
		expect(existsSync(tracked) || existsSync(untracked)).toBe(false)
		// `git:checkpoint` stages with `git add -A` (`git-checkpoint.ts`).
		git('add', '-A')
		expect(git('status', '--porcelain').trim()).toBe('D  src/tracked.ts')
	})

	it('unlinks a symbolic link whose target stays inside the worktree', async () => {
		const target = file_in(fixture.worktree, 'target.ts')
		const link = link_to(target, fixture.worktree)

		arrange(true)

		await expect(git_remove.run([link])).resolves.toBe(SUCCESS)
		expect([existsSync(link), existsSync(target)]).toStrictEqual([false, true])
	})
})

const REFUSED_TARGETS: ReadonlyArray<readonly [string, () => string, string]> = [
	['a path outside the worktree', (): string => file_in(fixture.base, OUTSIDE_FILE), OUTSIDE],
	[
		'a file in another worktree',
		(): string => file_in(path.join(fixture.base, 'other'), 'src/file.ts'),
		OUTSIDE,
	],
	[
		'a directory',
		(): string => path.dirname(file_in(fixture.worktree, 'dir/file.ts')),
		'not a regular file',
	],
	[GIT_METADATA, (): string => file_in(fixture.worktree, '.git'), GIT_METADATA],
	['git metadata in another case', (): string => file_in(fixture.worktree, '.GIT'), GIT_METADATA],
	['nested git metadata', (): string => file_in(fixture.worktree, 'sub/.git/HEAD'), GIT_METADATA],
	[
		'a link pointing outside the worktree',
		(): string => link_to(file_in(fixture.base, OUTSIDE_FILE), fixture.worktree),
		OUTSIDE,
	],
	[
		'an entry outside the worktree that links into it',
		(): string => link_to(file_in(fixture.worktree, 'inside.ts'), fixture.base),
		OUTSIDE,
	],
]

describe('git_remove.run — refused targets', () => {
	it.each(REFUSED_TARGETS)(REFUSES, async (_name, target_of, reason) => {
		const target = target_of()

		arrange(true)

		await expect(git_remove.run([target])).resolves.toBe(FAILURE)
		expect(error_output()).toContain(reason)
		expect(existsSync(target)).toBe(true)
	})

	it('refuses a missing file', async () => {
		arrange(true)

		await expect(git_remove.run([path.join(fixture.worktree, 'missing.ts')])).resolves.toBe(FAILURE)
		expect(error_output()).toContain('no such file')
	})
})

describe('git_remove.run — refused checkouts and arguments', () => {
	it.each([
		['the main checkout', false, FEATURE, 'not a linked worktree'],
		[DEFAULT_BRANCH, true, 'main', DEFAULT_BRANCH],
	])(REFUSES, async (_name, linked, branch, reason) => {
		const file = file_in(fixture.worktree, 'file.ts')

		arrange(linked, branch)

		await expect(git_remove.run([file])).resolves.toBe(FAILURE)
		expect(error_output()).toContain(reason)
		expect(existsSync(file)).toBe(true)
	})

	it.each([
		['no path', []],
		['two paths', ['a.ts', 'b.ts']],
		['a wildcard', ['src/*.ts']],
		['a brace expansion', ['src/{a,b}.ts']],
		['a blank path', ['  ']],
	])('prints the usage for %s', async (_name, argv) => {
		arrange(true)

		await expect(git_remove.run(argv)).resolves.toBe(USAGE_ERROR_EXIT_CODE)
		expect(error_output()).toContain('usage: pnpm josh git:remove <path>')
	})
})
