import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_handed_child } from './lane-handed-child'
import { lane_single_hold } from './lane-single-hold'
import { lane_starting } from './lane-starting'

// joshuafolkken/kit#9263: a handed-off run is starting while its process is alive and its lane unclaimed.

const LANE = { issue: '9263', directory: '/lanes/9263' }
const STARTED_AT = '2026-12-01T09:00:00.000Z'
const RUN = { keyword: 'fullrun', started_ms: Date.parse(STARTED_AT) }

beforeEach(() => {
	vi.spyOn(lane_single_hold, 'is_unclaimed').mockReturnValue(true)
	vi.spyOn(lane_handed_child, 'run_in').mockReturnValue(RUN)
	vi.spyOn(lane_single_hold, 'released_ms').mockReturnValue(undefined)
})

afterEach(() => vi.restoreAllMocks())

describe('lane_starting.run_of', () => {
	it('answers the living run of an unclaimed lane', () => {
		expect(lane_starting.run_of(LANE, [])).toStrictEqual(RUN)
	})

	it('answers none once the lane is claimed, without reading a process', () => {
		vi.mocked(lane_single_hold.is_unclaimed).mockReturnValue(false)

		expect(lane_starting.run_of(LANE, [])).toBeUndefined()
		expect(lane_handed_child.run_in).not.toHaveBeenCalled()
	})

	it('answers none when no run is alive, without reading the release', () => {
		vi.mocked(lane_handed_child.run_in).mockReturnValue(undefined)

		expect(lane_starting.run_of(LANE, [])).toBeUndefined()
		expect(lane_single_hold.released_ms).not.toHaveBeenCalled()
	})
})

describe('lane_starting.run_of — a lane whose hold was released', () => {
	it.each([0, 1])('answers none when released %i ms after the run started', (after_ms) => {
		vi.mocked(lane_single_hold.released_ms).mockReturnValue(RUN.started_ms + after_ms)

		expect(lane_starting.run_of(LANE, [])).toBeUndefined()
	})

	it('still answers the run when an earlier run released it', () => {
		vi.mocked(lane_single_hold.released_ms).mockReturnValue(RUN.started_ms - 1)

		expect(lane_starting.run_of(LANE, [])).toStrictEqual(RUN)
	})
})
