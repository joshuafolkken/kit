import { git_gh_issue_read } from '#scripts/gh/git-gh-issue-read'
import { git_command } from '#scripts/git/git-command'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// joshuafolkken/kit#5211: a lane child probes the paths dispatch gated on at its entry, before any
// reading, and stops there when a running lane planned one of them since. Kept apart from
// `run-entry-cli.test.ts`, which is at the file-length cap.

const josh_run_mock = vi.hoisted(() => vi.fn())
const is_child_mock = vi.hoisted(() => vi.fn())
const yield_mock = vi.hoisted(() => vi.fn())
const record_baseline_mock = vi.hoisted(() => vi.fn())
const print_section_mock = vi.hoisted(() => vi.fn(() => 0))
const print_once_mock = vi.hoisted(() => vi.fn(() => 0))
const SECTION = vi.hoisted(() => ({ ENTRY: 'entry', PROGRESS: 'run:progress' }))
const open_pr_mock = vi.hoisted(() => vi.fn())
const returned_mock = vi.hoisted(() => vi.fn((): string | undefined => undefined))
const labels_mock = vi.hoisted(() => vi.fn((): Array<string> => []))
const emit_plan_mock = vi.hoisted(() => vi.fn())
const fit_mock = vi.hoisted(() => vi.fn((_prep: { is_planned?: boolean }) => 'report'))
const halfrun_adopt_mock = vi.hoisted(() => vi.fn(async () => true))
const halfrun_pending_mock = vi.hoisted(() => vi.fn(async () => false))
const plan_at_entry_mock = vi.hoisted(() =>
	vi.fn(async (): Promise<number | undefined> => undefined),
)

const record_lap_mock = vi.hoisted(() => vi.fn(async (_lap: { step: string }) => undefined))

vi.mock('#scripts/lane/lane-ledger-write', () => ({
	lane_ledger_write: { record_ship_lap: record_lap_mock, target: async () => undefined },
}))
vi.mock('#scripts/run/entry/run-open-pr', () => ({ run_open_pr: { is_pending: open_pr_mock } }))
vi.mock('#scripts/run/entry/run-pr-return', () => ({
	run_pr_return: { read: async () => ({ red_checks: [], comments: [] }), format: returned_mock },
}))

vi.mock('#scripts/josh/josh-run', () => ({ josh_command: { josh_run: josh_run_mock } }))
vi.mock('#scripts/gh/git-gh-issue-read')
vi.mock('#scripts/notify/telegram-notify', () => ({ telegram_notify: { confirm: vi.fn() } }))
vi.mock('#scripts/issue/issue-state-cli', () => ({
	issue_state_cli: {
		read_issue: async () => ({
			kind: 'state',
			state: { state: 'OPEN', labels: labels_mock(), is_human_review: false },
		}),
	},
}))
vi.mock('#scripts/issue/issue-watch', () => ({
	issue_watch: { record_baseline_here: record_baseline_mock },
}))
vi.mock('#scripts/lane/lane-child-marker', () => ({
	lane_child_marker: { is_child_of: is_child_mock },
}))
vi.mock('#scripts/lane/lane-plan-check', () => ({
	lane_plan_check: { YIELD_EXIT_CODE: 2, yield_at_entry: yield_mock },
}))
vi.mock('#scripts/run/prep/run-prep-cli', () => ({
	run_prep_cli: {
		gather: async () => ({ content: { kind: 'ok', block: '', trust: { is_body_trusted: true } } }),
		to_parts: () => ({ state: { state: 'OPEN' } }),
	},
}))
vi.mock('./run-entry-spill', () => ({ run_entry_spill: { fit: fit_mock } }))
vi.mock('./run-entry-branch', () => ({
	run_entry_branch: { switch_to_issue_branch: async () => undefined },
}))
vi.mock('./run-entry-lane-plan', () => ({
	run_entry_lane_plan: { run_at_entry: plan_at_entry_mock },
}))
vi.mock('#scripts/backlog/backlog-plan-comment', () => ({
	backlog_plan_comment: { read_plan: async () => undefined },
}))
vi.mock('#scripts/run/label/run-label', () => ({ run_label: { mark: async () => true } }))
vi.mock('#scripts/run/event/run-event-plan', () => ({
	run_event_plan: { emit_plan: emit_plan_mock },
}))
vi.mock('#scripts/run/step/run-step-section', () => ({
	run_step_section: {
		...SECTION,
		print_section: print_section_mock,
		print_once: print_once_mock,
	},
}))
vi.mock('#scripts/run/entry/run-halfrun-resume', () => ({
	run_halfrun_resume: { adopt: halfrun_adopt_mock, is_pending: halfrun_pending_mock },
}))
vi.mock('#scripts/run/entry/run-prrun-resume', () => ({
	run_prrun_resume: { adopt: vi.fn(), resume_token: async () => undefined },
}))

const { run_entry_cli } = await import('./run-entry-cli')

const OK = 0
const ISSUE = '5171'
const FRESH = { code: OK, out: 'fresh' }
const HELD = { code: OK, out: 'hold' }
const UNDER = { code: OK, out: 'under' }
const RED_BUILD = 'red required check: build'
const GIVEN_BACK = 'lane given back at the entry'
const PLANNED_LABELS = ['run:lane', 'run:planned']
const EMPTY_BODY = { kind: 'read', text: '' } as const

const info_lines: Array<string> = []

beforeEach(() => {
	open_pr_mock.mockResolvedValue(false)
	// A lane child's sync reads how far `origin/main` is ahead (joshuafolkken/kit#9323): level, offline.
	vi.spyOn(git_command, 'fetch_branch').mockResolvedValue('')
	vi.spyOn(git_command, 'commit_count_beyond').mockResolvedValue(0)
	vi.mocked(git_gh_issue_read.issue_get_body_classified).mockResolvedValue(EMPTY_BODY)
	josh_run_mock.mockResolvedValueOnce(FRESH).mockResolvedValueOnce(HELD).mockResolvedValue(UNDER)
	info_lines.length = 0
	vi.spyOn(console, 'info').mockImplementation((line: string) => {
		info_lines.push(line)
	})
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('run_entry_cli.run — an existing fullrun pull request', () => {
	it('routes an existing fullrun pull request to the gate after claiming and reading the issue', async () => {
		is_child_mock.mockReturnValue(false)
		open_pr_mock.mockResolvedValue(true)
		yield_mock.mockResolvedValue(false)

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(info_lines.join('\n')).toContain('at: pr-open · to: fullrun · start: gate')
		expect(info_lines.join('\n')).toContain('verdict: gate')
		expect(record_baseline_mock).toHaveBeenCalledWith(ISSUE)
	})

	it('starts a returned pull request at implementation and prints what returned it', async () => {
		is_child_mock.mockReturnValue(false)
		open_pr_mock.mockResolvedValue(true)
		yield_mock.mockResolvedValue(false)
		returned_mock.mockReturnValueOnce(RED_BUILD)

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(info_lines.join('\n')).toContain('start: implement')
		expect(info_lines).toContain(RED_BUILD)
	})
})

describe('run_entry_cli.run — the entry probe of a lane child', () => {
	it('stops before the report and the investigation when the probe gives the lane back', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(true)

		expect(await run_entry_cli.run([ISSUE])).toBe(2)
		expect(yield_mock).toHaveBeenCalledExactlyOnceWith(Number(ISSUE))
		expect(info_lines.at(-1)).toContain(GIVEN_BACK)
		expect(info_lines.join('\n')).not.toContain('report')
		expect(record_baseline_mock).not.toHaveBeenCalled()
		expect(print_section_mock).not.toHaveBeenCalled()
	})

	it('runs on to the report when the probe finds no holder', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(info_lines.at(-1)).toContain('report')
		expect(print_section_mock).toHaveBeenCalledOnce()
	})

	// Moved from `run-entry-cli.test.ts`, which is at the file-length cap: the lane child's entry is here.
	it('skips cost --cut in a dispatched lane child, where the parent owns the budget', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)

		await run_entry_cli.run([ISSUE])

		expect(josh_run_mock.mock.calls.map((call) => call[0] as ReadonlyArray<string>)).toStrictEqual([
			['run:cut', '--resume', ISSUE],
			['run:hold', ISSUE, '--fullrun'],
		])
		expect(info_lines.at(-1)).toContain('cost: skipped')
	})

	it('probes nothing outside a lane child', async () => {
		is_child_mock.mockReturnValue(false)

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(yield_mock).not.toHaveBeenCalled()
		expect(plan_at_entry_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#5831: each child the entry runs is a lap under `run:entry`.
describe('run_entry_cli.run — the laps of a lane child entry', () => {
	it('times the label, the reads, the entry lane:plan and the baseline as run:entry laps', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)
		labels_mock.mockReturnValue(PLANNED_LABELS)
		plan_at_entry_mock.mockResolvedValueOnce(3)

		await run_entry_cli.run([ISSUE])

		expect(record_lap_mock.mock.calls.map(([lap]) => lap.step)).toEqual(
			expect.arrayContaining(
				['label', 'run:prep', 'lane:plan', 'issue baseline'].map((step) => `run:entry › ${step}`),
			),
		)
	})

	// joshuafolkken/kit#5860: the in-process steps between the children are laps too.
	it('times the overlap probe and the report as run:entry laps', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)

		await run_entry_cli.run([ISSUE])

		expect(record_lap_mock.mock.calls.map(([lap]) => lap.step)).toEqual(
			expect.arrayContaining(['lane:plan probe', 'report'].map((step) => `run:entry › ${step}`)),
		)
	})

	// The plan event ends the start to plan in lane:breakdown, so every entry lap ends before it.
	it('writes the plan event of a planned issue after its last lap', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)
		labels_mock.mockReturnValue(PLANNED_LABELS)
		plan_at_entry_mock.mockResolvedValueOnce(3)

		await run_entry_cli.run([ISSUE])

		const [plan_order = 0] = emit_plan_mock.mock.invocationCallOrder

		expect(Math.max(...record_lap_mock.mock.invocationCallOrder)).toBeLessThan(plan_order)
	})
})

// joshuafolkken/kit#5741: a planned issue's `lane:plan` runs at the entry, and its yield stops the entry
// the way the probe's does.
describe('run_entry_cli.run — lane:plan at the entry of a planned issue', () => {
	it('stops before the report when the entry lane:plan gives the lane back', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)
		labels_mock.mockReturnValue(PLANNED_LABELS)
		plan_at_entry_mock.mockResolvedValueOnce(2)

		expect(await run_entry_cli.run([ISSUE])).toBe(2)
		expect(plan_at_entry_mock).toHaveBeenCalledExactlyOnceWith(ISSUE, 'planned')
		expect(info_lines.at(-1)).toContain(GIVEN_BACK)
		expect(print_section_mock).not.toHaveBeenCalled()
	})

	it('runs on to the report on any other lane:plan verdict', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)
		labels_mock.mockReturnValue(PLANNED_LABELS)
		plan_at_entry_mock.mockResolvedValueOnce(3)

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(info_lines.at(-1)).toContain('report')
	})

	it('runs no lane:plan once the probe has given the lane back', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(true)

		expect(await run_entry_cli.run([ISSUE])).toBe(2)
		expect(plan_at_entry_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#5696: outside a lane child the entry prints the progress watcher's section once,
// after its own, since `run:progress --wait` starts in the background.
describe('run_entry_cli.run — the progress watcher section', () => {
	it('prints the watcher section once after the entry section outside a lane child', async () => {
		is_child_mock.mockReturnValue(false)

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(print_section_mock).toHaveBeenCalledExactlyOnceWith(SECTION.ENTRY)
		expect(print_once_mock).toHaveBeenCalledExactlyOnceWith(SECTION.PROGRESS)
		expect(print_section_mock.mock.invocationCallOrder[0]).toBeLessThan(
			print_once_mock.mock.invocationCallOrder[0] ?? 0,
		)
	})

	it('prints no watcher section in a lane child', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(print_once_mock).not.toHaveBeenCalled()
	})

	it('prints no watcher section when the entry section fails', async () => {
		is_child_mock.mockReturnValue(false)
		print_section_mock.mockReturnValueOnce(1)

		expect(await run_entry_cli.run([ISSUE])).toBe(1)
		expect(print_once_mock).not.toHaveBeenCalled()
	})

	// A resumed stop skips the entry section, and its watcher still starts in the background.
	it('prints the watcher section after the resume line of a halfrun stop', async () => {
		is_child_mock.mockReturnValue(false)
		josh_run_mock.mockReset().mockResolvedValueOnce(FRESH).mockResolvedValue(UNDER)
		halfrun_pending_mock.mockResolvedValueOnce(true)

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(info_lines.at(-1)).toContain('resume:')
		expect(print_section_mock).not.toHaveBeenCalled()
		expect(print_once_mock).toHaveBeenCalledExactlyOnceWith(SECTION.PROGRESS)
	})
})

// joshuafolkken/kit#5700: a lane dispatched again after a yield starts at the recorded plan, and the
// report it prints tells it to skip the investigator.
describe('run_entry_cli.run — a lane dispatched again after a yield', () => {
	it('starts past the plan and hands the report the planned stage when the plan is recorded', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)
		labels_mock.mockReturnValue(PLANNED_LABELS)

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(info_lines.join('\n')).toContain('at: planned · to: fullrun · start: implement')
		expect(fit_mock.mock.calls[0]?.[0]).toMatchObject({ is_planned: true })
	})

	it('starts from the plan as before when no plan was recorded before the yield', async () => {
		is_child_mock.mockReturnValue(true)
		yield_mock.mockResolvedValue(false)
		labels_mock.mockReturnValue(['run:lane'])

		expect(await run_entry_cli.run([ISSUE])).toBe(OK)
		expect(info_lines.join('\n')).toContain('at: fresh · to: fullrun · start: plan')
		expect(fit_mock.mock.calls[0]?.[0]).toMatchObject({ is_planned: false })
	})
})
