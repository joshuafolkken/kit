import { git_common_directory } from '#scripts/git/git-common-directory'
import { issue_cite } from '#scripts/issue/issue-cite'
import { process_identity } from '#scripts/josh/process-identity'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_child_record } from './lane-child-record'
import { lane_pause, type PauseProbes } from './lane-pause'
import { lane_process_table, type ProcessRow } from './lane-process-table'
import { lane_reap } from './lane-reap'

// joshuafolkken/kit#9269: the child `run:handoff` recorded is a root of the lane's tree, so a pause, a
// resume and a reap reach the same processes. Every signal here is a fake.

const ISSUE = '9269'
const LANE = { issue: ISSUE, directory: '/w/.kit-lanes/9269' }
const CHILD = 48_848
const SHELL = 48_900
const TEST_RUN = 48_950
const SECOND = 49_000
const KEYWORD = 'fullrun'
const MATCHED = 50_000
const OWN_PARENT = 60_000
const QUOTING = 70_000
const HANDOFF = 70_001
const CHILDREN: Record<number, Array<number>> = { [CHILD]: [SHELL], [SHELL]: [TEST_RUN] }
const PROMPT = `fullrun ${issue_cite.plain_for('program', ISSUE)}`
const make_directory = temporary_directory()

function probes_over(overrides: Partial<PauseProbes> = {}): PauseProbes {
	return {
		matching: () => [],
		children_of: (pid) => CHILDREN[pid] ?? [],
		parent_of: (pid) => ({ [process.pid]: OWN_PARENT })[pid],
		recorded: (issue) => (issue === ISSUE ? [CHILD] : []),
		residents: () => [],
		signal: () => true,
		terminate: () => true,
		...overrides,
	}
}

function row_of(pid: number, command: string, start = ''): ProcessRow {
	return { pid, parent: 1, time: '0:00.00', rss_kb: 1, stat: 'S', start, command }
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('lane_reap — the recorded child', () => {
	it('is paused, resumed and ended as one tree', () => {
		const probes = probes_over()
		const tree = [CHILD, SHELL, TEST_RUN]

		expect(lane_reap.lane_tree(ISSUE, probes)).toStrictEqual(tree)
		expect(lane_pause.pause_lane(LANE, probes).child).toStrictEqual(tree)
		expect(lane_pause.resume_lane(LANE, probes).child).toStrictEqual(tree)
		expect(lane_reap.reap_child(LANE, probes)).toStrictEqual(tree)
		expect(lane_reap.is_child_running(ISSUE, probes)).toBe(true)
	})

	it('is spared when it is the caller’s own ancestry', () => {
		const probes = probes_over({ recorded: () => [OWN_PARENT] })

		expect(lane_reap.lane_tree(ISSUE, probes)).toStrictEqual([])
		expect(lane_reap.is_child_running(ISSUE, probes)).toBe(false)
	})

	it('joins a child the pattern matches, each process once', () => {
		const matched = probes_over({ matching: () => [MATCHED, CHILD] })

		expect(lane_reap.lane_tree(ISSUE, matched)).toStrictEqual([MATCHED, CHILD, SHELL, TEST_RUN])
	})

	it('leaves a matched child’s tree unchanged where nothing is recorded', () => {
		const matched = probes_over({ matching: () => [CHILD], recorded: () => [] })

		expect(lane_reap.lane_tree(ISSUE, matched)).toStrictEqual([CHILD, SHELL, TEST_RUN])
	})

	it('is joined by a second child recorded beside it', () => {
		const both = probes_over({ recorded: () => [CHILD, SECOND] })

		expect(lane_reap.lane_tree(ISSUE, both)).toStrictEqual([CHILD, SECOND, SHELL, TEST_RUN])
	})
})

// The test runner's parent stands in for the recorded child: it is alive, and each test's probes leave
// it out of this process's ancestry.
const live = process.ppid

function use_own_repository(): void {
	const repository = make_directory('josh-lane-reap-recorded-')

	vi.spyOn(git_common_directory, 'repository').mockReturnValue(repository)
}

describe('lane_reap.SYSTEM_PROBES — the recorded child', () => {
	beforeEach(use_own_repository)

	it('finds the child from its record', () => {
		const { recorded } = lane_reap.SYSTEM_PROBES
		const probes = probes_over({ recorded })

		expect(lane_reap.lane_tree(ISSUE, probes)).toStrictEqual([])

		lane_child_record.record(ISSUE, live, KEYWORD)

		expect(lane_reap.lane_tree(ISSUE, probes)).toStrictEqual([live])
	})
})

function rows(): Array<ProcessRow> {
	return [
		row_of(live, `claude -p ${PROMPT}\n\nAgreed brief`, process_identity.read_start(live)),
		row_of(QUOTING, `grep -r "${PROMPT}" notes.md`),
		row_of(HANDOFF, `josh run:handoff fullrun ${ISSUE} --brief-file brief.md`),
	]
}

describe('lane_process_table.probes_of — the recorded child', () => {
	beforeEach(use_own_repository)

	it('finds it alone, never a process quoting its prompt nor the run:handoff command', () => {
		const probes = lane_process_table.probes_of(rows())

		expect(lane_reap.lane_tree(ISSUE, probes)).toStrictEqual([])

		lane_child_record.record(ISSUE, live, KEYWORD)

		expect(lane_reap.lane_tree(ISSUE, probes)).toStrictEqual([live])
	})

	it('leaves out a reused pid, whose start time differs', () => {
		const read_start = vi.spyOn(process_identity, 'read_start').mockReturnValue('an earlier start')

		expect(lane_child_record.record(ISSUE, live, KEYWORD)).toBe(true)

		read_start.mockRestore()

		const probes = lane_process_table.probes_of(rows())

		expect(lane_reap.lane_tree(ISSUE, probes)).toStrictEqual([])
	})
})
