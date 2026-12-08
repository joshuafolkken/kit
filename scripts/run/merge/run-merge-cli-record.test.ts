import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_merge_steps_fixture } from './run-merge-steps-fixture'

// joshuafolkken/kit#4734: a merged child is put on record once, dated to the merge's confirmation
// rather than to the end of the sync.

const emit_mock = vi.hoisted(() => vi.fn())
const recorded_mock = vi.hoisted(() => vi.fn())
const record_merge_mock = vi.hoisted(() => vi.fn())
const investigate_mock = vi.hoisted(() => vi.fn())
const follow_up_mock = vi.hoisted(() => vi.fn())
const baseline_mock = vi.hoisted(() => vi.fn())

vi.mock('#scripts/issue/issue-state-cli', () => ({
	issue_state_cli: {
		read_issue: vi
			.fn()
			.mockResolvedValue({ kind: 'state', state: { state: 'CLOSED', labels: [] } }),
	},
}))
vi.mock('#scripts/issue/issue-closing-pr')
vi.mock('#scripts/issue/issue-merged', () => ({
	issue_merged: { read_merge_state: vi.fn().mockResolvedValue(true) },
}))
vi.mock('#scripts/run/event/run-event-stream-emit', () => ({
	run_event_stream_emit: {
		emit: emit_mock,
		current_events: vi.fn().mockResolvedValue([]),
		invocation_or_all_events: recorded_mock,
	},
}))
vi.mock('#scripts/lane/lane-ledger-write', () => ({
	lane_ledger_write: { record_merge: record_merge_mock },
}))
vi.mock('#scripts/lane/lane-overrun', () => ({ lane_overrun: { investigate: investigate_mock } }))
vi.mock('#scripts/lane/lane-baseline', () => ({ lane_baseline: { investigate: baseline_mock } }))
vi.mock('./run-merge-follow-up', () => ({ run_merge_follow_up: { check: follow_up_mock } }))
vi.mock('./run-merge-steps', () => ({
	run_merge_steps: {
		ask_next: vi.fn().mockResolvedValue('2039'),
		do_merged: vi.fn(),
		has_resumable_cut: vi.fn().mockResolvedValue(false),
		is_over_budget: vi.fn().mockResolvedValue(false),
		refused_carry: vi.fn().mockResolvedValue(undefined),
	},
}))
vi.mock('#scripts/run/label/run-label', () => ({ run_label: { unmark: vi.fn() } }))

const { run_merge_cli } = await import('./run-merge-cli')
const { run_merge_steps } = await import('./run-merge-steps')

const CHILD = '4734'
const MERGE_TEXT = `#${CHILD} merged`
const { CONFIRMED_AT } = run_merge_steps_fixture
const REPORT_LEAD_MS = 180_000

function context(): NonNullable<ReturnType<typeof run_merge_cli.parse>> {
	const ctx = run_merge_cli.parse([CHILD])

	if (ctx === undefined) throw new Error('unparsable test arguments')

	return ctx
}

beforeEach(() => {
	vi.mocked(run_merge_steps.do_merged).mockImplementation(run_merge_steps_fixture.record_merged)
	emit_mock.mockReset().mockResolvedValue(undefined)
	recorded_mock.mockReset().mockResolvedValue([])
	record_merge_mock.mockReset().mockResolvedValue(undefined)
	investigate_mock.mockReset().mockResolvedValue(undefined)
	baseline_mock.mockReset().mockResolvedValue(undefined)
})

// joshuafolkken/kit#4751: the merged lane is asked for an overrun once its merge is on record, and
// the next child is still offered.
describe('run_merge_cli.merge_child — asking a merged lane for an overrun', () => {
	it('asks once the merge is on record, then offers the next child', async () => {
		const verdict = await run_merge_cli.merge_child(context())

		expect(investigate_mock).toHaveBeenCalledWith(Number(CHILD))
		expect(record_merge_mock.mock.invocationCallOrder[0]).toBeLessThan(
			investigate_mock.mock.invocationCallOrder[0] ?? 0,
		)
		expect(verdict.token).toBe('2039')
	})

	// joshuafolkken/kit#4887: every merge also asks whether the median lane is due an investigation.
	it('asks the baseline investigation at the merged lane too', async () => {
		await run_merge_cli.merge_child(context())

		expect(baseline_mock).toHaveBeenCalledWith(Number(CHILD))
	})

	// joshuafolkken/kit#9063: every merge names the follow-ups the child wrote and nobody filed.
	it('checks the merged child for unfiled follow-ups', async () => {
		await run_merge_cli.merge_child(context())

		expect(follow_up_mock).toHaveBeenCalledWith(CHILD)
	})
})

describe('run_merge_cli.merge_child — putting a merged child on record', () => {
	it('writes the merge event and the ledger entry for a merge not yet on record', async () => {
		await run_merge_cli.merge_child(context())

		expect(emit_mock).toHaveBeenCalledWith('merge', MERGE_TEXT, { at: CONFIRMED_AT })
		expect(record_merge_mock).toHaveBeenCalledWith(Number(CHILD), CONFIRMED_AT)
	})

	it('writes neither again for a merge already on the stream', async () => {
		recorded_mock.mockResolvedValue([{ kind: 'merge', text: MERGE_TEXT }])

		await run_merge_cli.merge_child(context())

		expect(emit_mock).not.toHaveBeenCalledWith('merge', expect.anything(), expect.anything())
		expect(record_merge_mock).not.toHaveBeenCalled()
	})

	it('records a merge whose stream holds only another child’s merge', async () => {
		recorded_mock.mockResolvedValue([{ kind: 'merge', text: '#4714 merged' }])

		await run_merge_cli.merge_child(context())

		expect(record_merge_mock).toHaveBeenCalledWith(Number(CHILD), CONFIRMED_AT)
	})

	// joshuafolkken/kit#6677: both writes carry the ship's earlier report, not the confirmation.
	it('dates both writes to the child’s ship report before the confirmation', async () => {
		const reported = new Date(CONFIRMED_AT.getTime() - REPORT_LEAD_MS)
		const report = {
			at: reported.toISOString(),
			kind: 'ship-stage',
			text: `#${CHILD} report done report`,
		}

		recorded_mock.mockResolvedValue([report])

		await run_merge_cli.merge_child(context())

		expect(emit_mock).toHaveBeenCalledWith('merge', MERGE_TEXT, { at: reported })
		expect(record_merge_mock).toHaveBeenCalledWith(Number(CHILD), reported)
	})
})
