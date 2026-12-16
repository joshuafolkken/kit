import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import { issue_handoff_filing } from '#scripts/issue/issue-handoff-filing'
import { issue_state_cli, type StateRead } from '#scripts/issue/issue-state-cli'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { lane_open } from '#scripts/lane/lane-open'
import { detached_launch, type LaunchResult } from '#scripts/run/detached-launch'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_handoff_cli } from './run-handoff-cli'
import { run_handoff_cli_fixture } from './run-handoff-cli-fixture'
import { run_handoff_park } from './run-handoff-park'

// joshuafolkken/kit#9267: a parked Issue is refused at the hand-off, not by the review broker after the
// child implemented it.

const make_directory = temporary_directory('suite')
const BRIEF_FILE = path.join(make_directory('josh-run-handoff-park-'), 'brief.md')
const BRIEF_FLAG = '--brief-file'
const PARKED = 'needs-decision'
const NOT_STARTED: LaunchResult = { kind: 'failed', note: 'stopped by the test' }
const { fake } = run_handoff_cli_fixture

writeFileSync(BRIEF_FILE, 'Agreed brief')

beforeEach(() => {
	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
})

afterEach(() => {
	vi.restoreAllMocks()
})

function labelled(labels: Array<string>): StateRead {
	return { kind: 'state', state: { state: 'OPEN', labels, is_human_review: false } }
}

// joshuafolkken/kit#9807: run:park --clear lifts run:stalled too.
describe('run_handoff_cli.run on a run:stalled Issue', () => {
	it('names run:park --clear as the way out', async () => {
		const { ports, lines } = fake({ parked_label: async () => 'run:stalled' })

		expect(await run_handoff_cli.run(['halfrun', '12', BRIEF_FLAG, BRIEF_FILE], ports)).toBe(1)
		expect(lines.join('\n')).toContain('run `pnpm josh run:park 12 --clear`')
	})
})

describe('run_handoff_cli.run on a parked Issue', () => {
	it('starts nothing and writes no adopt row, and names how the owner lifts it', async () => {
		const write_adopt_row = vi.fn(async () => undefined)
		const { ports, requests, lines } = fake({
			parked_label: async () => PARKED,
			resolve_commit: async () => 'abc1234def',
			write_adopt_row,
		})
		const argv = ['fullrun', '12', BRIEF_FLAG, BRIEF_FILE, '--wip', 'x']

		expect(await run_handoff_cli.run(argv, ports)).toBe(1)
		expect(requests).toHaveLength(0)
		expect(write_adopt_row).not.toHaveBeenCalled()
		expect(lines.join('\n')).toContain('#12 is parked (`needs-decision`)')
		expect(lines.join('\n')).toContain('--from-user`, run `pnpm josh run:park 12 --clear`')
	})

	it('starts the child once the mark is lifted', async () => {
		const { ports, requests } = fake()

		expect(await run_handoff_cli.run(['fullrun', '12', BRIEF_FLAG, BRIEF_FILE], ports)).toBe(0)
		expect(requests).toHaveLength(1)
	})

	it('says run:park --clear does not lift another park label', async () => {
		const { ports, lines } = fake({ parked_label: async () => 'needs-human-review' })

		expect(await run_handoff_cli.run(['halfrun', '12', BRIEF_FLAG, BRIEF_FILE], ports)).toBe(1)
		expect(lines.join('\n')).toContain('`run:park --clear` does not lift `needs-human-review`')
	})

	it('leaves a kickoff and an unnumbered run alone', async () => {
		const parked_label = vi.fn(async () => PARKED)
		const { ports, requests } = fake({ parked_label })

		await run_handoff_cli.run(['kickoff', '12', BRIEF_FLAG, BRIEF_FILE], ports)
		await run_handoff_cli.run(['fullrun', 'new', BRIEF_FLAG, BRIEF_FILE], ports)

		expect(parked_label).not.toHaveBeenCalled()
		expect(requests).toHaveLength(2)
	})
})

// The real ports, with everything past the refusal stopped: a missing label read would otherwise open a lane.
describe('run_handoff_cli.run on its live ports', () => {
	it('reads the labels of the Issue itself and refuses a parked one', async () => {
		vi.spyOn(lane_child_marker, 'is_child_of').mockReturnValue(false)
		vi.spyOn(issue_handoff_filing, 'is_handed_off').mockReturnValue(false)
		vi.spyOn(issue_state_cli, 'read_issue').mockResolvedValue(labelled([PARKED]))

		const open_lane = vi.spyOn(lane_open, 'open_lane').mockResolvedValue({ kind: 'full' })
		const launch = vi.spyOn(detached_launch, 'launch').mockReturnValue(NOT_STARTED)
		const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

		expect(await run_handoff_cli.run(['fullrun', '12', BRIEF_FLAG, BRIEF_FILE])).toBe(1)
		expect(write).toHaveBeenCalledWith(expect.stringContaining('#12 is parked'))
		expect(open_lane).not.toHaveBeenCalled()
		expect(launch).not.toHaveBeenCalled()
	})
})

describe('run_handoff_park.parked_label', () => {
	it('names the park label the Issue carries', async () => {
		vi.spyOn(issue_state_cli, 'read_issue').mockResolvedValue(labelled(['bug', PARKED]))

		expect(await run_handoff_park.parked_label('12')).toBe(PARKED)
	})

	it('passes needs-human-merge, which waits on the merge alone', async () => {
		vi.spyOn(issue_state_cli, 'read_issue').mockResolvedValue(labelled(['needs-human-merge']))

		expect(await run_handoff_park.parked_label('12')).toBeUndefined()
	})

	it('reads an unreadable Issue as not parked', async () => {
		vi.spyOn(issue_state_cli, 'read_issue').mockResolvedValue({ kind: 'unreadable' })

		expect(await run_handoff_park.parked_label('12')).toBeUndefined()
	})
})
