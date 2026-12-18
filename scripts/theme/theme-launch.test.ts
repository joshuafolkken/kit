import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { git_spawn_sync } from '#scripts/git/git-spawn-sync'
import { start_exec } from '#scripts/init/start-exec'
import { working_tree } from '#scripts/init/working-tree'
import { npm_registry } from '#scripts/version/npm-registry'
import { temporary_directory } from '#tools/test/temporary-directory'
import { execaSync } from 'execa'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { theme_launch } from './theme-launch'

// `theme:launch` refuses outside a theme add-on before it reads anything from npm or GitHub.

vi.mock('execa', () => ({ execaSync: vi.fn() }))

const create_directory = temporary_directory()
const THEME_PACKAGE = '@joshuafolkken/josh-theme-pinned'
const REGISTRY_DOWN = 'registry down'

function repository_with(manifest: object | undefined): string {
	const root = create_directory('theme-launch-')

	if (manifest !== undefined) {
		writeFileSync(path.join(root, 'package.json'), JSON.stringify(manifest))
	}

	return root
}

afterEach(() => {
	vi.restoreAllMocks()
})

// Every local read the launch makes before and between its two registry reads, answered without a
// child process; each registry read throws only when asked to stop on a failure.
function failed_command(): ReturnType<typeof execaSync> {
	const result = { exitCode: 1 }

	return result as unknown as ReturnType<typeof execaSync>
}

function stub_local_reads(): void {
	vi.mocked(execaSync).mockReturnValue(failed_command())
	vi.spyOn(working_tree, 'dirty_tree_refusal').mockReturnValue(undefined)
	vi.spyOn(start_exec, 'is_gh_signed_in').mockReturnValue(true)
	vi.spyOn(start_exec, 'git_succeeds').mockReturnValue(false)
	vi.spyOn(start_exec, 'git_read').mockReturnValue('0')
	vi.spyOn(git_spawn_sync, 'origin_url').mockReturnValue(undefined)
}

function throwing_when_asked<T>(fallback: T): (name: string, failure?: string) => T {
	return function read(_name: string, failure?: string): T {
		if (failure === 'throw_unless_absent') throw new Error(REGISTRY_DOWN)

		return fallback
	}
}

describe('theme_launch.main — a failed registry read', () => {
	it("stops on kit's latest version instead of reading it as unknown", async () => {
		stub_local_reads()
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		vi.spyOn(console, 'info').mockImplementation(vi.fn())
		vi.spyOn(npm_registry, 'read_latest').mockImplementation(throwing_when_asked(undefined))
		vi.spyOn(npm_registry, 'read_release_times').mockReturnValue(undefined)

		await expect(
			theme_launch.main(['--dry-run'], repository_with({ name: THEME_PACKAGE })),
		).resolves.toBe(1)
		expect(error).toHaveBeenCalledWith(REGISTRY_DOWN)
	})

	it("stops on the theme's releases instead of reading them as not published", async () => {
		stub_local_reads()
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		vi.spyOn(console, 'info').mockImplementation(vi.fn())
		vi.spyOn(npm_registry, 'read_latest').mockReturnValue('1.0.0')
		vi.spyOn(npm_registry, 'read_release_times').mockImplementation(throwing_when_asked(undefined))

		await expect(
			theme_launch.main(['--dry-run'], repository_with({ name: THEME_PACKAGE })),
		).resolves.toBe(1)
		expect(error).toHaveBeenCalledWith(REGISTRY_DOWN)
	})
})

describe('theme_launch.main', () => {
	it('refuses a package that is not a theme add-on', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await expect(
			theme_launch.main(['--dry-run'], repository_with({ name: '@someone/kit' })),
		).resolves.toBe(1)
		expect(error).toHaveBeenCalledWith(expect.stringContaining('@someone/kit is not one'))
	})

	it('refuses a directory without a package.json', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await expect(theme_launch.main(['--dry-run'], repository_with(undefined))).resolves.toBe(1)
		expect(error).toHaveBeenCalledWith(expect.stringContaining('josh-theme-<name>'))
	})
})
