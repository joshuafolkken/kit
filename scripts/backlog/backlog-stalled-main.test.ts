import { main_entry_fixture } from '#scripts/josh/main-entry-fixture'
import { describe, it, vi } from 'vitest'

// joshuafolkken/kit#10050: the detached stall check's entry.

const { run } = vi.hoisted(() => ({ run: vi.fn() }))

vi.mock('./backlog-stalled-detect', () => ({
	backlog_stalled_detect: { run_stall_check: run },
}))

const CASES = main_entry_fixture.entry_cases({
	command: 'stop:stall-check',
	entry: 'scripts/backlog/backlog-stalled-main.ts',
	library: 'scripts/backlog/backlog-stalled-detect.ts',
	run,
	called_with: [],
	has_own_exit_code: true,
})

describe('backlog-stalled-main', () => {
	it.each(CASES)('%s', async (_name, check) => {
		await check()
	})
})
