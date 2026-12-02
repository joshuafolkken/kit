import { main_entry_fixture } from '#scripts/josh/main-entry-fixture'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { collect } = vi.hoisted(() => ({ collect: vi.fn() }))

vi.mock('./run-handoff-collect', () => ({ run_handoff_collect: { collect } }))

const ENTRY = 'scripts/run/handoff/run-handoff-collect-main.ts'
const ISSUE = '9336'

beforeEach(() => {
	collect.mockReset()
	collect.mockResolvedValue(undefined)
})

describe('run-handoff-collect-main', () => {
	it('collects the issue it is given and leaves the exit code at success', async () => {
		expect(await main_entry_fixture.run_entry(ENTRY, [ISSUE])).toBe(0)
		expect(collect).toHaveBeenCalledWith(ISSUE)
	})

	it('collects nothing without an issue', async () => {
		expect(await main_entry_fixture.run_entry(ENTRY, [])).toBe(0)
		expect(collect).not.toHaveBeenCalled()
	})
})
