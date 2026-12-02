import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { lane_child_record } from '#scripts/lane/lane-child-record'
import { lane_registry } from '#scripts/lane/lane-registry'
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
const STARTED = 'started (pid'
const { fake } = run_handoff_cli_fixture

writeFileSync(BRIEF_FILE, 'Agreed brief')

beforeEach(() => {
	const repository = make_directory('josh-run-handoff-started-repository-')

	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
	vi.spyOn(git_common_directory, 'repository').mockReturnValue(repository)
	// The fixture starts its child in `/repo`.
	vi.spyOn(lane_registry, 'lane_location').mockResolvedValue({ issue: ISSUE, directory: '/repo' })
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_handoff_cli.run — the started child', () => {
	it('records a detached child, which is read back under its issue', async () => {
		const { ports, lines } = fake({ launch: () => ({ kind: 'launched', pid: process.pid }) })

		await run_handoff_cli.run(['fullrun', ISSUE, BRIEF_FLAG, BRIEF_FILE], ports)

		expect(lane_child_record.live_children(ISSUE)).toMatchObject([
			{ pid: process.pid, keyword: 'fullrun' },
		])
		expect(lines.join('\n')).not.toContain(NOTE)
	})

	// joshuafolkken/kit#9336: no `backlogrun` parent collects a handed-off lane's merge.
	it('launches the collector of the recorded child’s merge', async () => {
		const collect = vi.fn()
		const { ports } = fake({ launch: () => ({ kind: 'launched', pid: process.pid }), collect })

		await run_handoff_cli.run(['fullrun', ISSUE, BRIEF_FLAG, BRIEF_FILE], ports)

		expect(collect).toHaveBeenCalledWith(ISSUE)
	})

	it('leaves out a child outside its issue’s lane, and says so', async () => {
		vi.spyOn(lane_registry, 'lane_location').mockResolvedValue({
			issue: ISSUE,
			directory: '/.repo-lanes/12',
		})
		const collect = vi.fn()
		const { ports, lines } = fake({
			launch: () => ({ kind: 'launched', pid: process.pid }),
			collect,
		})

		await run_handoff_cli.run(['fullrun', ISSUE, BRIEF_FLAG, BRIEF_FILE], ports)

		expect(collect).not.toHaveBeenCalled()
		expect(lane_child_record.live_pids(ISSUE)).toStrictEqual([])
		expect(lines.join('\n')).toContain(NOTE)
	})
})

describe('run_handoff_cli.run — a started child that cannot be recorded', () => {
	it('still reports the child started when its lane cannot be read', async () => {
		vi.spyOn(lane_registry, 'lane_location').mockRejectedValue(new Error('no repository'))
		const { ports, lines } = fake()

		await expect(
			run_handoff_cli.run(['fullrun', ISSUE, BRIEF_FLAG, BRIEF_FILE], ports),
		).resolves.toBe(0)
		expect(lines.join('\n')).toContain(NOTE)
		expect(lines.join('\n')).toContain(STARTED)
	})

	it('says so when the child could not be recorded, and still reports it started', async () => {
		vi.spyOn(lane_child_record, 'record').mockReturnValue(false)
		const { ports, lines } = fake()

		await expect(
			run_handoff_cli.run(['fullrun', ISSUE, BRIEF_FLAG, BRIEF_FILE], ports),
		).resolves.toBe(0)
		expect(lines.join('\n')).toContain(NOTE)
		expect(lines.join('\n')).toContain(STARTED)
	})
})

describe('run_handoff_cli.run — a start that names no detached child', () => {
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
