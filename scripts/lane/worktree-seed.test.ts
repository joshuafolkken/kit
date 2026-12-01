import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ESLINT_CACHE_FILE } from '#scripts/josh/josh-command-types'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { worktree_seed } from './worktree-seed'

const make_directory = temporary_directory('suite')

// joshuafolkken/kit#9255: a producer's worktree is warmed from the main checkout the way a lane is.

const scratch = make_directory('worktree-seed-test-')
// Git resolves a checkout to its real path, and ESLint keys cache entries by that spelling.
const MAIN = path.join(realpathSync(scratch), 'main')
const WORKTREE = path.join(MAIN, '.claude', 'worktrees', 'agent-test')
const SOURCE_FILE = path.join('scripts', 'a.ts')

function git(...arguments_: Array<string>): void {
	execFileSync('git', arguments_, { cwd: MAIN, stdio: 'ignore' })
}

function open_main_with_worktree(): void {
	mkdirSync(MAIN, { recursive: true })
	git('init', '-q', '-b', 'main')
	git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init')
	git('worktree', 'add', '-q', WORKTREE)
}

describe('seeding a producer worktree', () => {
	it('copies the main eslint cache into the worktree and rebases its keys', () => {
		open_main_with_worktree()
		writeFileSync(
			path.join(MAIN, ESLINT_CACHE_FILE),
			JSON.stringify([path.join(MAIN, SOURCE_FILE)]),
		)

		expect(worktree_seed.seed_worktree(WORKTREE)).toBe('seeded')

		const copied = readFileSync(path.join(WORKTREE, ESLINT_CACHE_FILE), 'utf8')

		expect(copied).toContain(path.join(WORKTREE, SOURCE_FILE))
		expect(copied).not.toContain(path.join(MAIN, SOURCE_FILE))
	})

	it('leaves the worktree usable when the main checkout has no cache', () => {
		expect(worktree_seed.seed_worktree(WORKTREE)).toBe('seeded')
		expect(existsSync(path.join(WORKTREE, '.cspellcache'))).toBe(false)
	})

	it('does nothing in the main checkout itself', () => {
		expect(worktree_seed.seed_worktree(MAIN)).toBe('not-a-linked-worktree')
	})
})
