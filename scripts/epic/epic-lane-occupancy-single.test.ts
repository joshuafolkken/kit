import { auto_ok_fixture, CREATED_EARLIER } from '#scripts/auto-ok/auto-ok-fixture'
import { IN_PROGRESS_LABEL } from '#scripts/issue/issue-labels'
import { lane_single_hold } from '#scripts/lane/lane-single-hold'
import { lane_state } from '#scripts/lane/lane-state'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BusyRead } from './epic-busy'
import { epic_lane_occupancy } from './epic-lane-occupancy'
import { epic_stopped_fixture } from './epic-stopped-fixture'

const { RUNNING, STOPPED, lane, record, records } = epic_stopped_fixture

const READING: BusyRead = {
	kind: 'busy',
	issues: [RUNNING, STOPPED].map((issue) =>
		auto_ok_fixture.issue(Number(issue), CREATED_EARLIER, [IN_PROGRESS_LABEL]),
	),
}

beforeEach(epic_stopped_fixture.arrange)
afterEach(() => vi.restoreAllMocks())

// joshuafolkken/kit#9242: off the unknown list, a live single run read as stopped, and a `run:solo`
// child was offered beside it.
it.each([
	['no record', new Map([[RUNNING, record(RUNNING)]])],
	['a record', records()],
])('keeps a single run’s holder with %s and no visible process', async (_name, states) => {
	vi.mocked(lane_state.read_states).mockResolvedValue(states)
	vi.spyOn(lane_single_hold, 'is_held').mockImplementation(
		(directory) => directory === lane(STOPPED).directory,
	)

	const result = await epic_lane_occupancy.read(READING, true)

	expect(result.read).toEqual(READING)
	expect(result.use?.occupied).toBe(1)
})
