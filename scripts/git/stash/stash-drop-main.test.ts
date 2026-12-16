import { main_entry_fixture } from '#scripts/josh/main-entry-fixture'
import { describe, it, vi } from 'vitest'

const { run } = vi.hoisted(() => ({ run: vi.fn() }))

vi.mock('./stash-drop-cli', () => ({ stash_drop_cli: { run } }))

const CASES = main_entry_fixture.entry_cases({
	command: 'stash:drop',
	entry: 'scripts/git/stash/stash-drop-main.ts',
	library: 'scripts/git/stash/stash-drop-cli.ts',
	run,
})

describe('stash-drop-main', () => {
	it.each(CASES)('%s', async (_name, check) => {
		await check()
	})
})
