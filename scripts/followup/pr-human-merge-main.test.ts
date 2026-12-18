import { main_entry_fixture } from '#scripts/josh/main-entry-fixture'
import { describe, it, vi } from 'vitest'

const { run } = vi.hoisted(() => ({ run: vi.fn() }))

vi.mock('./pr-human-merge', () => ({ pr_human_merge: { run } }))

const CASES = main_entry_fixture.entry_cases({
	command: 'pr:human-merge',
	entry: 'scripts/followup/pr-human-merge-main.ts',
	library: 'scripts/followup/pr-human-merge.ts',
	run,
})

describe('pr-human-merge-main', () => {
	it.each(CASES)('%s', async (_name, check) => {
		await check()
	})
})
