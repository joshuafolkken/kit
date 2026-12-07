import type { Bundle } from '#scripts/run/board/serve/run-board-serve-bundle'
import { describe, expect, it, vi } from 'vitest'
import type { SeedResult } from './worktree-seed'

// joshuafolkken/kit#9255: the `josh worktree:seed` entry says what the seed did.
// joshuafolkken/kit#9335: and ends on whether a served board finds its bundle.

const FOUND: Bundle = { path: '/run-board-web.abc123.js', body: Buffer.from('') }

async function run_entry(result: SeedResult, bundle: Bundle | undefined): Promise<Array<string>> {
	vi.resetModules()

	// The entry runs on load, so the spies go on the instances the reloaded entry will import.
	const { worktree_seed } = await import('./worktree-seed')
	const { run_board_serve_bundle } = await import('#scripts/run/board/serve/run-board-serve-bundle')

	vi.spyOn(worktree_seed, 'seed_worktree').mockResolvedValue(result)
	vi.spyOn(run_board_serve_bundle, 'bundle_of').mockResolvedValue(bundle)
	const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

	await import('./worktree-seed-main')

	return info.mock.calls.map((call) => String(call[0]))
}

describe('the worktree:seed entry', () => {
	it('reports a prepared worktree and ends on the found bundle', async () => {
		const lines = await run_entry({ outcome: 'prepared', output: '' }, FOUND)

		expect(lines[0]).toContain('dist built')
		expect(lines.at(-1)).toContain(`board bundle: found (${FOUND.path})`)
	})

	it('ends on a missing bundle when none is built', async () => {
		const lines = await run_entry({ outcome: 'ready', output: '' }, undefined)

		expect(lines.at(-1)).toContain('board bundle: missing')
	})

	it('prints a failed install with its output', async () => {
		const lines = await run_entry({ outcome: 'install-failed', output: 'boom' }, undefined)

		expect(lines.slice(0, -1)).toEqual([expect.stringContaining('install failed'), 'boom'])
	})

	it('ends on a stale bundle when the build failed over an old one', async () => {
		const lines = await run_entry({ outcome: 'build-failed', output: 'boom' }, FOUND)

		expect(lines.at(-1)).toContain(`board bundle: stale (${FOUND.path})`)
	})

	it('reports that the main checkout has nothing to seed', async () => {
		const lines = await run_entry({ outcome: 'not-a-linked-worktree', output: '' }, undefined)

		expect(lines[0]).toContain('nothing to seed')
	})
})
