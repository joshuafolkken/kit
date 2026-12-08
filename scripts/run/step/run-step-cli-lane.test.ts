import type { IssueState } from '#scripts/issue/issue-state'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import type { PrepParts } from '#scripts/run/prep/run-prep'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_step } from './run-step'

// `run:step` as a lane child reads it — the position a lane's own stream gives, and the `lane:plan`
// command a planned child runs before its first edit (joshuafolkken/kit#4923).

const ISSUE = '4910'
const RUN_START = '2026-10-25T14:42:26.000Z'
const FOREIGN_PID = 5151
const FOREIGN_CARRY = {
	kind: 'carried',
	carry: {
		started_at: RUN_START,
		owner_pid: FOREIGN_PID,
		invocation: 'backlogrun #5381',
		is_handed_off: false,
	},
}
const lane_child_mock = vi.hoisted(() => vi.fn(() => true))
const lane_plan_lines_mock = vi.hoisted(() => vi.fn())
const to_parts_mock = vi.hoisted(() => vi.fn())
const read_carry_mock = vi.hoisted(() => vi.fn())
const record_step_mock = vi.hoisted(() => vi.fn())

vi.mock('#scripts/run/prep/run-prep-cli', () => ({
	run_prep_cli: { parse_number: () => ISSUE, gather: async () => ({}), to_parts: to_parts_mock },
}))

vi.mock('#scripts/run/carry/run-carry', () => ({
	run_carry: {
		repository_directory: async () => '/repo',
		read_carry: read_carry_mock,
		carry_path: (directory: string) => `${directory}/carry`,
		retrospective_done_of: () => false,
		is_at_cut_cap: () => false,
	},
}))

vi.mock('#scripts/lane/lane-reap', () => ({ lane_reap: { own_ancestry: () => new Set() } }))
vi.mock('#scripts/lane/lane-child-marker', () => ({
	lane_child_marker: { is_child_of: lane_child_mock, marked_issue: () => undefined },
}))
vi.mock('./run-step-lane-plan', () => ({
	run_step_lane_plan: { lines_for: lane_plan_lines_mock },
}))
vi.mock('./run-step-progress', () => ({ run_step_progress: { record: record_step_mock } }))

const { run_step_cli } = await import('./run-step-cli')

const OPEN_STATE: IssueState = { state: 'OPEN', labels: [], is_human_review: false }
const PARTS: PrepParts = {
	issue_number: ISSUE,
	content_body: 'body',
	state: OPEN_STATE,
	state_failure: '',
	latest_scope: 'skip',
	latest_reason: 'window is 12h',
	has_changes: false,
	locations: '',
	ship_problems: [],
}
const LANE_PLAN_LINE = `pnpm josh lane:plan ${ISSUE} scripts/lane/lane-overrun-mechanisms-cli.ts`
const IMPORTS_HINT = 'Append `--imports <path>...`'
const info_mock = vi.fn()

function stream(events: ReadonlyArray<RunEvent>): void {
	vi.spyOn(run_event_stream, 'read_events').mockReturnValue([...events])
}

function printed_lines(): Array<string> {
	return info_mock.mock.calls.map((call) => String(call[0]))
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(info_mock)
	vi.spyOn(console, 'error').mockImplementation(vi.fn())
	vi.stubEnv('JOSH_RUN_HEADLESS', '')
	lane_child_mock.mockReturnValue(true)
	to_parts_mock.mockReturnValue(PARTS)
	read_carry_mock.mockReturnValue({ kind: 'carried', carry: { started_at: RUN_START } })
	lane_plan_lines_mock.mockResolvedValue([])
	stream([])
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
	info_mock.mockReset()
})

describe('run_step_cli.run — a lane child', () => {
	// joshuafolkken/kit#3039: another lane's merge under the batch's carry scope was read as a planned lane
	// child's position, so `run:step` told it to stop while `run:entry` / `run:next` said implement.
	it('answers implement to a lane child whose stream ends in another issue’s merge', async () => {
		stream([
			{ pos: 1, at: RUN_START, kind: 'plan', text: `planned #${ISSUE}` },
			{ pos: 2, at: RUN_START, kind: 'merge', text: '#3027 merged' },
		])

		await run_step_cli.run([ISSUE])

		expect(printed_lines()[0]).toBe(run_step.IMPLEMENT)
	})

	it('prints the lane:plan command and its --imports hint right under implement', async () => {
		lane_plan_lines_mock.mockResolvedValue([LANE_PLAN_LINE, IMPORTS_HINT])

		await run_step_cli.run([ISSUE])

		expect(printed_lines().slice(0, 3)).toStrictEqual([
			run_step.IMPLEMENT,
			LANE_PLAN_LINE,
			IMPORTS_HINT,
		])
		expect(lane_plan_lines_mock).toHaveBeenCalledWith(ISSUE, true)
	})

	// joshuafolkken/kit#5016: the whole chain under implement led a lane child into step 1's main:merge.
	it('prints its own step of the chain under implement, never the main:merge step', async () => {
		await run_step_cli.run([ISSUE])

		expect(printed_lines().join('\n')).toContain('0. **A lane child**')
		expect(printed_lines().join('\n')).not.toContain('`pnpm josh run:chain <N>` in one Bash call')
	})

	it('prints no lane:plan command away from implement', async () => {
		lane_plan_lines_mock.mockResolvedValue([LANE_PLAN_LINE])
		stream([{ pos: 1, at: RUN_START, kind: 'ship-stop', text: `#${ISSUE} gate failed` }])

		await run_step_cli.run([ISSUE])

		expect(printed_lines()[0]).toBe(`pnpm josh ship --log ${ISSUE}`)
		expect(printed_lines()).not.toContain(LANE_PLAN_LINE)
		expect(lane_plan_lines_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#6598: the computed position goes to the `step` event writer.
describe('run_step_cli.run — the fullrun step', () => {
	it('records the fullrun step of the action it computed', async () => {
		stream([{ pos: 1, at: RUN_START, kind: 'ship-stop', text: `#${ISSUE} gate failed` }])

		await run_step_cli.run([ISSUE])

		expect(record_step_mock).toHaveBeenCalledWith(
			ISSUE,
			`pnpm josh ship --log ${ISSUE}`,
			'ship-stop',
		)
	})
})

// joshuafolkken/kit#5430: a person running fullrun in a lane is not the batch's dispatched child.
describe('run_step_cli.run — an interactive fullrun beside a backlog parent', () => {
	beforeEach(() => {
		lane_child_mock.mockReturnValue(false)
		read_carry_mock.mockReturnValue(structuredClone(FOREIGN_CARRY))
	})

	it.each([run_event_stream.EVENT_KIND.CHILD_LAUNCH, 'merge', 'stop', 'drain'])(
		'ignores another owner’s %s without changing its carry',
		async (kind) => {
			stream([{ pos: 1, at: RUN_START, kind, text: `#${ISSUE} dispatched` }])

			await run_step_cli.run([ISSUE])

			expect(printed_lines()[0]).toBe(run_step.IMPLEMENT)
			expect(read_carry_mock.mock.results[0]?.value).toStrictEqual(FOREIGN_CARRY)
		},
	)

	it('still reads its own ship position beside another owner’s backlog carry', async () => {
		stream([
			{ pos: 1, at: RUN_START, kind: 'ship-stop', text: `#${ISSUE} gate failed` },
			{
				pos: 2,
				at: RUN_START,
				kind: run_event_stream.EVENT_KIND.CHILD_LAUNCH,
				text: '#99 dispatched',
			},
		])

		await run_step_cli.run([ISSUE])

		expect(printed_lines()[0]).toBe(`pnpm josh ship --log ${ISSUE}`)
	})
})
