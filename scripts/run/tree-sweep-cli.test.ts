import { COMMAND_MAP } from '#scripts/josh/josh-command-map'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The entry's argument handling only: what the sweep does to the trees is `tree-sweep-repo.test.ts`'s,
// against a real repository.

const mocks = vi.hoisted(() => ({ sweep: vi.fn<(is_applied: boolean) => Promise<number>>() }))

vi.mock('./tree-sweep-repo', () => ({ tree_sweep_repo: { sweep: mocks.sweep } }))

const { tree_sweep_cli } = await import('./tree-sweep-cli')

const SUCCESS = 0
const FAILURE = 1

beforeEach(() => {
	mocks.sweep.mockReset().mockResolvedValue(SUCCESS)
	vi.spyOn(console, 'error').mockReturnValue()
})

describe('tree_sweep_cli.run', () => {
	it('lists without applying when given no argument (ac-7549c95e)', async () => {
		expect(await tree_sweep_cli.run([])).toBe(SUCCESS)
		expect(mocks.sweep).toHaveBeenCalledWith(false)
	})

	it('applies with --apply and returns the sweep’s exit code', async () => {
		mocks.sweep.mockResolvedValue(FAILURE)

		expect(await tree_sweep_cli.run(['--apply'])).toBe(FAILURE)
		expect(mocks.sweep).toHaveBeenCalledWith(true)
	})

	it('refuses any other argument and sweeps nothing', async () => {
		expect(await tree_sweep_cli.run(['--force'])).toBe(FAILURE)
		expect(mocks.sweep).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith('Usage: josh tree:sweep [--apply]')
	})
})

describe('josh tree:sweep registration', () => {
	it('is registered as a josh command', () => {
		expect(COMMAND_MAP['tree:sweep']?.script).toBe('scripts/run/tree-sweep-cli.ts')
	})
})
