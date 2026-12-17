import { main_entry_fixture } from '#scripts/josh/main-entry-fixture'
import { describe, it, vi } from 'vitest'

const { run } = vi.hoisted(() => ({ run: vi.fn() }))

vi.mock('./role-rules-cli', () => ({ role_rules_cli: { run } }))

const CASES = main_entry_fixture.entry_cases({
	command: 'role:rules',
	entry: 'scripts/rules/role-rules-main.ts',
	library: 'scripts/rules/role-rules-cli.ts',
	run,
})

describe('role-rules-main', () => {
	it.each(CASES)('%s', async (_name, check) => {
		await check()
	})
})
