import { describe, expect, it, vi } from 'vitest'
import { git_utilities } from './constants'
import { git_command } from './git-command'
import { git_common_directory } from './git-common-directory'

// The memo here is module state, so this file runs alone: nothing else has seeded it. The synchronous
// read resolves git through `get_git_command_for_spawn` once per spawn, so that call counts spawns.
describe('one git spawn to resolve the repository (#9352)', () => {
	it('answers the synchronous read from the asynchronous one without a second git', async () => {
		const [, common] = await git_command.git_directories()
		const spawns = vi.spyOn(git_utilities, 'get_git_command_for_spawn')

		expect(await git_common_directory.read_repository()).toBe(common)

		const before = spawns.mock.calls.length

		expect(git_common_directory.repository()).toBe(common)
		expect(spawns.mock.calls).toHaveLength(before)
	})
})
