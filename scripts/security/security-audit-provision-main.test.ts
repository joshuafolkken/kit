import { HOOK_BUNDLES } from '#scripts/build/build-hooks'
import { main_entry_fixture } from '#scripts/josh/main-entry-fixture'
import { describe, expect, it, vi } from 'vitest'

const { run, pin, record_from_stdin, read_stdin } = vi.hoisted(() => ({
	run: vi.fn(),
	pin: vi.fn(),
	record_from_stdin: vi.fn(),
	read_stdin: vi.fn(),
}))

const RULES = 'first-use rules'

vi.mock('./security-audit-provision', () => ({ security_audit_provision: { run } }))
vi.mock('#scripts/rules/session-start-rules', () => ({
	session_start_rules: { render: (): string => RULES },
}))
vi.mock('#scripts/discovery/session-owner-pin', () => ({ session_owner_pin: { pin } }))
vi.mock('#scripts/josh/session-model-record', () => ({
	session_model_record: { record_from_stdin, read_stdin },
}))

const ENTRY = 'scripts/security/security-audit-provision-main.ts'
const SESSION_START_FLAG = '--session-start'
const SESSION_MODEL_FLAG = '--session-model'
const SUBAGENT_START_FLAG = '--subagent-start'

function payload_of(agent_type: string): string {
	return JSON.stringify({ agent_type })
}

const PRINTED = `${RULES}\n`
const SUBAGENT_OUTPUT = {
	hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext: RULES },
}

const CASES = main_entry_fixture.entry_cases({
	command: 'audit:provision',
	entry: ENTRY,
	library: 'scripts/security/security-audit-provision.ts',
	run,
	has_own_exit_code: true,
})

describe('security-audit-provision-main', () => {
	it.each(CASES)('%s', async (_name, check) => {
		await check()
	})

	it('pins the owner and records the model only at session start', async () => {
		await main_entry_fixture.run_entry(ENTRY, [])

		expect(pin).not.toHaveBeenCalled()
		expect(record_from_stdin).not.toHaveBeenCalled()

		await main_entry_fixture.run_entry(ENTRY, [SESSION_START_FLAG])

		expect(pin).toHaveBeenCalledOnce()
		expect(record_from_stdin).toHaveBeenCalledOnce()
	})

	it('provisions nothing at session start, leaving the fetch to the first audit', async () => {
		await main_entry_fixture.run_entry(ENTRY, [SESSION_START_FLAG])

		expect(pin).toHaveBeenCalledOnce()
		expect(run).not.toHaveBeenCalled()
	})

	it('provisions on a manual call', async () => {
		await main_entry_fixture.run_entry(ENTRY, ['--force'])

		expect(run).toHaveBeenCalledWith(['--force'])
		expect(pin).not.toHaveBeenCalled()
	})

	it('records the model alone on a clear start, provisioning nothing', async () => {
		await main_entry_fixture.run_entry(ENTRY, [SESSION_MODEL_FLAG])

		expect(record_from_stdin).toHaveBeenCalledOnce()
		expect(pin).not.toHaveBeenCalled()
		expect(run).not.toHaveBeenCalled()
	})

	it('is the source the session-start hook bundle is built from', () => {
		expect(HOOK_BUNDLES).toContainEqual({ source: ENTRY, out: 'audit-provision' })
	})
})

describe('security-audit-provision-main — the first-use rules', () => {
	it.each([[SESSION_START_FLAG], [SESSION_MODEL_FLAG]])(
		'prints the first-use rules on a %s start',
		async (flag) => {
			const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

			await main_entry_fixture.run_entry(ENTRY, [flag])

			expect(write).toHaveBeenCalledWith(PRINTED)
			write.mockRestore()
		},
	)

	it('prints no rules on a manual call', async () => {
		const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

		await main_entry_fixture.run_entry(ENTRY, [])

		expect(write).not.toHaveBeenCalledWith(PRINTED)
		write.mockRestore()
	})
})

describe('security-audit-provision-main — the subagent start', () => {
	it('hands the rules to a subagent as its start context, recording nothing', async () => {
		const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

		read_stdin.mockResolvedValue(payload_of('producer'))
		await main_entry_fixture.run_entry(ENTRY, [SUBAGENT_START_FLAG])

		expect(write).toHaveBeenCalledWith(`${JSON.stringify(SUBAGENT_OUTPUT)}\n`)
		expect(pin).not.toHaveBeenCalled()
		expect(record_from_stdin).not.toHaveBeenCalled()
		expect(run).not.toHaveBeenCalled()
		write.mockRestore()
	})

	it.each([['{"agent_type":"reviewer"}'], ['{}'], ['']])(
		'keeps the rules for a subagent payload %j',
		async (payload) => {
			const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

			read_stdin.mockResolvedValue(payload)
			await main_entry_fixture.run_entry(ENTRY, [SUBAGENT_START_FLAG])

			expect(write).toHaveBeenCalledWith(`${JSON.stringify(SUBAGENT_OUTPUT)}\n`)
			write.mockRestore()
		},
	)

	it.each([['design-consultant'], ['kit:design-consultant']])(
		'hands a %s unit no rules',
		async (agent_type) => {
			const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

			read_stdin.mockResolvedValue(payload_of(agent_type))
			const code = await main_entry_fixture.run_entry(ENTRY, [SUBAGENT_START_FLAG])

			expect(code).toBe(0)
			expect(write).not.toHaveBeenCalled()
			write.mockRestore()
		},
	)
})
