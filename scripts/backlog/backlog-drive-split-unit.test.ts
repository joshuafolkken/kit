import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import type { EpicSubject } from '#scripts/epic/epic-validate'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { EPIC_LABEL } from '#scripts/issue/issue-labels'
import { size_estimate } from '#scripts/issue/size-estimate'
import { lane_implement_rate_read } from '#scripts/lane/lane-implement-rate-read'
import { run_carry } from '#scripts/run/carry/run-carry'
import type { AttachedLaunchResult, LaunchRequest } from '#scripts/run/detached-launch'
import { split_assess } from '#scripts/split/split-assess'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive_split_unit, type SplitPorts } from './backlog-drive-split-unit'
import { backlog_drive_unit } from './backlog-drive-unit'

const ISSUE = '7182'
const GIT_DIRECTORY = '/repo/.git'
const RATE = { median: 3, lanes: 4 }
const OVER_LINES = 400
const WITHIN_LINES = 200
const COMPLETED: AttachedLaunchResult = { kind: 'completed', pid: 1, exit_code: 0 }

function body_of(lines: number): string {
	return `## 背景\n\n- 規模見積もり: 約 1 ファイル / ${String(lines)} 行（テスト除く）`
}

function subject_of(body: string, labels: ReadonlyArray<string> = [], state = 'OPEN'): EpicSubject {
	return { number: Number(ISSUE), state, labels, body }
}

const OVER = subject_of(body_of(OVER_LINES))
const REASONED = subject_of(
	`${body_of(OVER_LINES)}\n${split_assess.reason_prefix()} one deliverable`,
)

interface Fake {
	ports: SplitPorts
	requests: Array<LaunchRequest>
}

// `reads` answers the read before the unit, then the one after it, the last repeating.
function fake(reads: ReadonlyArray<EpicSubject | undefined>, is_repository = true): Fake {
	const requests: Array<LaunchRequest> = []
	const queue = [...reads]
	const ports: SplitPorts = {
		read: async () => (queue.length > 1 ? queue.shift() : queue[0]),
		measurements: async () => ({ implement_rate: RATE, growth: {} }),
		repository_directory: async () => (is_repository ? GIT_DIRECTORY : undefined),
		launch_attached: async (request) => {
			requests.push(request)

			return COMPLETED
		},
		environment: {},
		cwd: '/repo',
		now: () => 1,
	}

	return { ports, requests }
}

// The agent CLI is absent where CI runs, so its installed check is answered here.
beforeEach(() => {
	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
})

afterEach(() => {
	vi.restoreAllMocks()
})

// joshuafolkken/kit#7182: an issue over the size bar is judged for a split before any lane opens.
describe('backlog_drive_split_unit.run — over the size bar', () => {
	it('answers split once the unit made the issue an epic', async () => {
		const { ports, requests } = fake([OVER, subject_of(body_of(OVER_LINES), [EPIC_LABEL])])

		await expect(backlog_drive_split_unit.run(ISSUE, ports)).resolves.toBe('split')
		const argv = JSON.stringify(requests[0]?.argv)

		expect(requests).toHaveLength(1)
		expect(argv).toContain(
			`epic --promote ${ISSUE} <N1> <N2> ... --rationale-file .josh/tmp/split-${ISSUE}-rationale.md`,
		)
		expect(argv).not.toContain('run:split')
		expect(argv).toContain(`.josh/tmp/split-${ISSUE}-<k>.md`)
		expect(argv).toContain('issue:plan --planned --no-notify')
		expect(argv).toContain('issue:file --publish <E>')
		expect(requests[0]?.log_path).toContain(`-split-${ISSUE}-1.log`)
	})

	it('answers split once the unit closed the issue', async () => {
		const { ports } = fake([OVER, subject_of(body_of(OVER_LINES), [], 'CLOSED')])

		await expect(backlog_drive_split_unit.run(ISSUE, ports)).resolves.toBe('split')
	})

	it('answers launch when the unit recorded why it stays one', async () => {
		const { ports, requests } = fake([OVER, REASONED])

		await expect(backlog_drive_split_unit.run(ISSUE, ports)).resolves.toBe('launch')
		expect(requests).toHaveLength(1)
	})

	it('answers launch when the unit wrote neither, so the lane still opens', async () => {
		const { ports } = fake([OVER])

		await expect(backlog_drive_split_unit.run(ISSUE, ports)).resolves.toBe('launch')
	})

	it('answers launch without a unit outside a repository', async () => {
		const { ports, requests } = fake([OVER], false)

		await expect(backlog_drive_split_unit.run(ISSUE, ports)).resolves.toBe('launch')
		expect(requests).toHaveLength(0)
	})
})

// joshuafolkken/kit#7925: the unit asks for the same kind-led no-split reason as every size refusal.
describe('backlog_drive_split_unit.run — the no-split reason it asks for', () => {
	it('asks for the reason with its kind', async () => {
		const { ports, requests } = fake([OVER, REASONED])

		await backlog_drive_split_unit.run(ISSUE, ports)

		expect(JSON.stringify(requests[0]?.argv)).toContain(size_estimate.reason_hint())
	})
})

async function brief_argv(): Promise<string> {
	const { ports, requests } = fake([OVER, REASONED])

	await backlog_drive_split_unit.run(ISSUE, ports)

	return JSON.stringify(requests[0]?.argv)
}

// joshuafolkken/kit#7998: a declared order is refused without its reason, so the brief asks for both.
// joshuafolkken/kit#7915: per-child chains are the default; --ordered is kept for a true series.
describe('backlog_drive_split_unit.run — the order reason it asks for', () => {
	it('asks for a kind and a reason beside any declared order', async () => {
		expect(await brief_argv()).toContain(
			String.raw`[--chain \"#A -> #C\" ... --order-reason \"#A -> #C: <kind> — <reason>\"`,
		)
	})

	it('keeps --ordered for a true series only', async () => {
		expect(await brief_argv()).toContain('--ordered only when every child waits on the one before')
	})
})

function raw_of(labels: ReadonlyArray<string>): string {
	const body = body_of(OVER_LINES)

	return JSON.stringify({
		number: Number(ISSUE),
		state: 'OPEN',
		labels: labels.map((name) => ({ name })),
		body,
	})
}

describe('backlog_drive_split_unit.run — production ports', () => {
	it('reads the issue from gh and launches the unit through the shared launcher', async () => {
		vi.spyOn(git_gh_command, 'issue_get_labels_and_body')
			.mockResolvedValueOnce(raw_of([]))
			.mockResolvedValueOnce(raw_of([EPIC_LABEL]))
		vi.spyOn(lane_implement_rate_read, 'measurements').mockResolvedValue({
			implement_rate: RATE,
			growth: {},
		})
		vi.spyOn(run_carry, 'repository_directory').mockResolvedValue(GIT_DIRECTORY)
		const launch = vi.spyOn(backlog_drive_unit, 'launch_attached').mockResolvedValue(COMPLETED)

		await expect(backlog_drive_split_unit.run(ISSUE)).resolves.toBe('split')
		expect(git_gh_command.issue_get_labels_and_body).toHaveBeenCalledWith(ISSUE)
		expect(launch).toHaveBeenCalledOnce()
	})
})

describe('backlog_drive_split_unit.run — no unit is due', () => {
	it('runs no unit for an issue within the bar', async () => {
		const { ports, requests } = fake([subject_of(body_of(WITHIN_LINES))])

		await expect(backlog_drive_split_unit.run(ISSUE, ports)).resolves.toBe('launch')
		expect(requests).toHaveLength(0)
	})

	it('runs no unit once a reason it stays one is recorded', async () => {
		const { ports, requests } = fake([REASONED])

		await expect(backlog_drive_split_unit.run(ISSUE, ports)).resolves.toBe('launch')
		expect(requests).toHaveLength(0)
	})

	it('runs no unit for an issue it could not read', async () => {
		const { ports, requests } = fake([undefined])

		await expect(backlog_drive_split_unit.run(ISSUE, ports)).resolves.toBe('launch')
		expect(requests).toHaveLength(0)
	})
})
