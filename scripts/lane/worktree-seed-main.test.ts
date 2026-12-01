import { describe, expect, it, vi } from 'vitest'

// joshuafolkken/kit#9255: the `josh worktree:seed` entry says which of its two outcomes happened.

async function run_entry(outcome: 'seeded' | 'not-a-linked-worktree'): Promise<string> {
	vi.resetModules()

	// The entry runs on load, so the spy goes on the instance the reloaded entry will import.
	const { worktree_seed } = await import('./worktree-seed')

	vi.spyOn(worktree_seed, 'seed_worktree').mockReturnValue(outcome)
	const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

	await import('./worktree-seed-main')

	return String(info.mock.calls[0]?.[0])
}

describe('the worktree:seed entry', () => {
	it('reports a seeded worktree', async () => {
		expect(await run_entry('seeded')).toContain('caches copied')
	})

	it('reports that the main checkout has nothing to seed', async () => {
		expect(await run_entry('not-a-linked-worktree')).toContain('nothing to seed')
	})
})
