import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { lane_child_record } from '#scripts/lane/lane-child-record'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_handoff_cli } from './run-handoff-cli'
import { run_handoff_cli_fixture } from './run-handoff-cli-fixture'

// joshuafolkken/kit#9269: a detached hand-off records the child it started under its issue.

const make_directory = temporary_directory('suite')
const BRIEF_FILE = path.join(make_directory('josh-run-handoff-started-'), 'brief.md')
const BRIEF_FLAG = '--brief-file'
const ISSUE = '12'
const NOTE = 'pid not recorded'
const { fake } = run_handoff_cli_fixture

writeFileSync(BRIEF_FILE, 'Agreed brief')

beforeEach(() => {
	const repository = make_directory('josh-run-handoff-started-repository-')

	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
	vi.spyOn(git_common_directory, 'repository').mockReturnValue(repository)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_handoff_cli.run — the started child', () => {
	it('records a detached child, which is read back under its issue', async () => {
		const { ports, lines } = fake({ launch: () => ({ kind: 'launched', pid: process.pid }) })

		await run_handoff_cli.run(['fullrun', ISSUE, BRIEF_FLAG, BRIEF_FILE], ports)

		expect(lane_child_record.live_pid(ISSUE)).toBe(process.pid)
		expect(lines.join('\n')).not.toContain(NOTE)
	})

	it('says so when the child could not be recorded, and still reports it started', async () => {
		vi.spyOn(lane_child_record, 'record').mockReturnValue(false)
		const { ports, lines } = fake()

		await expect(
			run_handoff_cli.run(['fullrun', ISSUE, BRIEF_FLAG, BRIEF_FILE], ports),
		).resolves.toBe(0)
		expect(lines.join('\n')).toContain(NOTE)
		expect(lines.join('\n')).toContain('started (pid')
	})

	it.each([
		{ why: 'a detached line with no issue', argv: ['fullrun', 'new', 'Add a flag'] },
		{ why: 'a waited kickoff', argv: ['kickoff', 'new'] },
	])('records no process for $why', async ({ argv }) => {
		const record = vi.spyOn(lane_child_record, 'record')
		const { ports, requests } = fake()

		await run_handoff_cli.run([...argv, BRIEF_FLAG, BRIEF_FILE], ports)

		expect(requests).toHaveLength(1)
		expect(record).not.toHaveBeenCalled()
	})
})
