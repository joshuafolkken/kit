import { beforeEach, describe, expect, it, vi } from 'vitest'

// joshuafolkken/kit#4916: `run:merge` withdraws the open lane of a child it booked withdrawn unless a
// withdrawal is already on the stream, through the `run:wake` sweep's guarded path.

const events_mock = vi.hoisted(() => vi.fn())
const find_lane_mock = vi.hoisted(() => vi.fn())
const withdraw_lane_mock = vi.hoisted(() => vi.fn())
const emit_mock = vi.hoisted(() => vi.fn())
const park_mock = vi.hoisted(() => vi.fn())
const release_mock = vi.hoisted(() => vi.fn())
const COLLECTED = vi.hoisted(() => ({ note: 'withdrawn note', is_retry: false }))

vi.mock('#scripts/run/event/run-event-stream-emit', () => ({
	run_event_stream_emit: { current_events: events_mock, emit: emit_mock },
}))
vi.mock('#scripts/run/park/run-stalled-park', () => ({
	run_stalled_park: { apply: park_mock },
}))
vi.mock('#scripts/run/park/run-park-release', () => ({
	run_park_release: { release: release_mock },
}))
vi.mock('#scripts/lane/lane-registry', () => ({
	lane_registry: { find_open_lane: find_lane_mock },
}))
vi.mock('#scripts/lane/lane-withdraw-closed', () => ({
	lane_withdraw_closed: { withdraw_lane: withdraw_lane_mock },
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
	park_mock.mockReset().mockResolvedValue(true)
	release_mock.mockReset().mockResolvedValue(0)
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
			'yielded to #6207, which held one of its planned files',
		)
	})

	it('keeps the original reason when no holder can be read (ac-7f57b406) (ac-793430d0)', async () => {
		expect(await run_merge_withdrawn.collect_yield(CHILD)).toStrictEqual(COLLECTED)
		expect(withdraw_lane_mock).toHaveBeenCalledWith(
			LANE,
			lane_yield.YIELD_REASON,
			'yield',
			lane_yield.YIELD_REASON,
		)
	})

	it('has nothing to close where the lane is already closed', async () => {
		find_lane_mock.mockResolvedValue(undefined)

		expect(await run_merge_withdrawn.collect_yield(CHILD)).toStrictEqual(NOTHING)
		expect(withdraw_lane_mock).not.toHaveBeenCalled()
	})

	it('records no event and parks nothing for a yield that closes (ac-44d2edfb)', async () => {
		await run_merge_withdrawn.collect_yield(CHILD)

		expect(emit_mock).not.toHaveBeenCalled()
		expect(park_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9594: a yielded lane kept for unpushed commits is recorded with its reason every
// pass, and parked at the cap, so the drive stops adopting it.
const KEPT = 'its branch has commits on no remote'
const YIELD_NOTE = { ...WITHDRAW_EVENT, kind: 'note', text: `#${CHILD} yielded its lane: x` }
const KEPT_NOTE = {
	...WITHDRAW_EVENT,
	kind: 'note',
	text: `#${CHILD}${run_merge_withdrawn.KEPT_MARK}${KEPT}`,
}
// The notes of every kept collection before the one that parks.
const KEPT_NOTES = Array.from({ length: run_merge_withdrawn.KEPT_CAP - 1 }, () => KEPT_NOTE)

describe('run_merge_withdrawn.collect_yield on a kept lane', () => {
	beforeEach(() => {
		withdraw_lane_mock.mockResolvedValue({ ...COLLECTED, kept: KEPT })
	})

	it('records a note with the reason it was kept (ac-50a3d415)', async () => {
		events_mock.mockResolvedValue([YIELD_NOTE])
		await run_merge_withdrawn.collect_yield(CHILD)

		expect(emit_mock).toHaveBeenCalledExactlyOnceWith('note', KEPT_NOTE.text)
		expect(park_mock).not.toHaveBeenCalled()
	})

	it('parks once the cap of kept notes is reached (ac-14b1f4f0)', async () => {
		events_mock.mockResolvedValue([YIELD_NOTE, ...KEPT_NOTES])
		const collected = await run_merge_withdrawn.collect_yield(CHILD)

		expect(park_mock).toHaveBeenCalledWith(CHILD, expect.stringContaining(KEPT), expect.any(String))
		expect(release_mock).toHaveBeenCalledWith(CHILD)
		expect(emit_mock).not.toHaveBeenCalled()
		expect(collected.note).toContain('parked')
	})
})

describe('run_merge_withdrawn.collect_yield — which kept notes count', () => {
	beforeEach(() => {
		withdraw_lane_mock.mockResolvedValue({ ...COLLECTED, kept: KEPT })
	})

	it("does not restart the count at another issue's yield", async () => {
		const other_yield = { ...YIELD_NOTE, text: '#1 yielded its lane: x' }

		events_mock.mockResolvedValue([YIELD_NOTE, ...KEPT_NOTES, other_yield])
		await run_merge_withdrawn.collect_yield(CHILD)

		expect(park_mock).toHaveBeenCalledOnce()
	})

	it('counts only the kept notes since the newest yield', async () => {
		events_mock.mockResolvedValue([...KEPT_NOTES, YIELD_NOTE])
		await run_merge_withdrawn.collect_yield(CHILD)

		expect(park_mock).not.toHaveBeenCalled()
		expect(emit_mock).toHaveBeenCalledOnce()
	})
})
