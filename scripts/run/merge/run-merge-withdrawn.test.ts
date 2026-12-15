import { beforeEach, describe, expect, it, vi } from 'vitest'

// joshuafolkken/kit#4916: `run:merge` withdraws the open lane of a child it booked withdrawn unless a
// withdrawal is already on the stream, through the `run:wake` sweep's guarded path.

const events_mock = vi.hoisted(() => vi.fn())
const find_lane_mock = vi.hoisted(() => vi.fn())
const withdraw_lane_mock = vi.hoisted(() => vi.fn())
const emit_mock = vi.hoisted(() => vi.fn())
const has_unpushed_mock = vi.hoisted(() => vi.fn())
const unmark_mock = vi.hoisted(() => vi.fn())
const COLLECTED = vi.hoisted(() => ({ note: 'withdrawn note', is_retry: false }))

vi.mock('#scripts/run/event/run-event-stream-emit', () => ({
	run_event_stream_emit: { current_events: events_mock, emit: emit_mock },
}))
vi.mock('#scripts/run/label/run-label', () => ({
	run_label: { unmark: unmark_mock },
}))
vi.mock('#scripts/lane/lane-registry', () => ({
	lane_registry: { find_open_lane: find_lane_mock },
}))
vi.mock('#scripts/lane/lane-withdraw-closed', () => ({
	lane_withdraw_closed: { withdraw_lane: withdraw_lane_mock, has_unpushed: has_unpushed_mock },
}))

const { run_merge_withdrawn } = await import('./run-merge-withdrawn')
const { lane_yield } = await import('#scripts/lane/lane-yield')

const CHILD = '4906'
const LANE = { issue: CHILD, branch: `${CHILD}-lane` }
const NOTHING = { note: undefined, is_retry: false }
const WITHDRAW_EVENT = {
	pos: 1,
	at: '2026-10-25T00:00:00.000Z',
	kind: 'withdraw',
	text: `#${CHILD} withdrawn by a person: x`,
}

beforeEach(() => {
	events_mock.mockReset().mockResolvedValue([])
	find_lane_mock.mockReset().mockResolvedValue(LANE)
	withdraw_lane_mock.mockReset().mockResolvedValue(COLLECTED)
	emit_mock.mockReset().mockResolvedValue(undefined)
	has_unpushed_mock.mockReset().mockResolvedValue(false)
	unmark_mock.mockReset().mockResolvedValue(undefined)
})

describe('run_merge_withdrawn.collect', () => {
	it('withdraws the open lane of a child no one withdrew, as run:merge', async () => {
		expect(await run_merge_withdrawn.collect(CHILD)).toStrictEqual(COLLECTED)
		expect(withdraw_lane_mock).toHaveBeenCalledWith(
			LANE,
			run_merge_withdrawn.UNMERGED_REASON,
			'merge',
		)
	})

	it('leaves a child a person already withdrew alone', async () => {
		events_mock.mockResolvedValue([WITHDRAW_EVENT])

		expect(await run_merge_withdrawn.collect(CHILD)).toStrictEqual(NOTHING)
		expect(withdraw_lane_mock).not.toHaveBeenCalled()
	})

	it('has nothing to withdraw where no lane is open', async () => {
		find_lane_mock.mockResolvedValue(undefined)

		expect(await run_merge_withdrawn.collect(CHILD)).toStrictEqual(NOTHING)
		expect(withdraw_lane_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#4926: a child that gave its lane back noted it from inside the lane, which
// `run:merge` closes, named as the yield.
describe('run_merge_withdrawn.collect_yield', () => {
	it('names the holder and the re-queue point (ac-bfd33e73)', async () => {
		events_mock.mockResolvedValue([
			{ ...WITHDRAW_EVENT, kind: 'note', text: `#${CHILD} yielded its lane: overlaps #6207` },
		])

		expect(await run_merge_withdrawn.collect_yield(CHILD)).toStrictEqual(COLLECTED)
		expect(withdraw_lane_mock).toHaveBeenCalledWith(
			LANE,
			'yielded to #6207, which held one of its planned files; re-queues after #6207 merges',
			'yield',
		)
	})

	it('keeps the original reason when no holder can be read (ac-7f57b406) (ac-793430d0)', async () => {
		expect(await run_merge_withdrawn.collect_yield(CHILD)).toStrictEqual(COLLECTED)
		expect(withdraw_lane_mock).toHaveBeenCalledWith(LANE, lane_yield.YIELD_REASON, 'yield')
	})

	it('has nothing to close where the lane is already closed', async () => {
		find_lane_mock.mockResolvedValue(undefined)

		expect(await run_merge_withdrawn.collect_yield(CHILD)).toStrictEqual(NOTHING)
		expect(withdraw_lane_mock).not.toHaveBeenCalled()
	})

	it('records no event for a yield that closes (ac-44d2edfb)', async () => {
		await run_merge_withdrawn.collect_yield(CHILD)

		expect(emit_mock).not.toHaveBeenCalled()
		expect(unmark_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9766: a yielded lane with unpushed commits is kept and resumes — its `in-progress`
// comes off, and nothing is closed or parked; only the keep is recorded (joshuafolkken/kit#9773).
describe('run_merge_withdrawn.collect_yield on a kept lane', () => {
	beforeEach(() => {
		has_unpushed_mock.mockResolvedValue(true)
	})

	it('takes the in-progress label off and leaves the lane open', async () => {
		const collected = await run_merge_withdrawn.collect_yield(CHILD)

		expect(unmark_mock).toHaveBeenCalledExactlyOnceWith(CHILD)
		expect(withdraw_lane_mock).not.toHaveBeenCalled()
		expect(collected).toStrictEqual({ note: expect.stringContaining('resumes'), is_retry: false })
	})

	it('records the keep as a note the yield cap reads (ac-f0fab4d4)', async () => {
		await run_merge_withdrawn.collect_yield(CHILD)
		const [kind, text] = emit_mock.mock.calls[0] ?? []

		expect(emit_mock).toHaveBeenCalledOnce()
		expect(lane_yield.is_kept_note({ pos: 0, at: '', kind, text })).toBe(true)
	})

	it('reads the lane branch for unpushed commits', async () => {
		await run_merge_withdrawn.collect_yield(CHILD)

		expect(has_unpushed_mock).toHaveBeenCalledWith(LANE.branch)
	})
})
