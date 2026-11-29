import { main_entry_fixture } from '#scripts/josh/main-entry-fixture'
import { describe, it, vi } from 'vitest'

const { run } = vi.hoisted(() => ({ run: vi.fn() }))

vi.mock('./git-remove', () => ({ git_remove: { run } }))

const CASES = main_entry_fixture.entry_cases({
	command: 'git:remove',
	entry: 'scripts/git/git-remove-main.ts',
	library: 'scripts/git/git-remove.ts',
	run,
})

describe('git-remove-main', () => {
	it.each(CASES)('%s', async (_name, check) => {
		await check()
	})
})
