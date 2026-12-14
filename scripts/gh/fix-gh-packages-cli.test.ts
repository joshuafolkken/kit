import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fix_gh_packages } from './fix-gh-packages'

vi.mock('./fix-gh-packages', () => ({ fix_gh_packages: { main: vi.fn() } }))

const CLI_PATH = fileURLToPath(new URL('fix-gh-packages-cli.ts', import.meta.url))
const ORIGINAL_ARGV = process.argv

afterEach(() => {
	process.argv = ORIGINAL_ARGV
	vi.mocked(fix_gh_packages.main).mockReset()
	vi.resetModules()
})

describe('fix-gh-packages-cli', () => {
	it('runs the lockfile repair when the dispatcher names it as the script', async () => {
		process.argv = [process.execPath, CLI_PATH]

		await import('./fix-gh-packages-cli')

		expect(fix_gh_packages.main).toHaveBeenCalledOnce()
	})

	it('does nothing when imported by another script', async () => {
		process.argv = [process.execPath, '/elsewhere/other.ts']

		await import('./fix-gh-packages-cli')

		expect(fix_gh_packages.main).not.toHaveBeenCalled()
	})
})
