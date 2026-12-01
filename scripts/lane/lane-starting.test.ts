import { git_directory } from '#scripts/discovery/git-directory'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_tail } from '#scripts/run/event/run-event-tail'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_handed_child } from './lane-handed-child'
import { lane_single_hold } from './lane-single-hold'
import { lane_starting } from './lane-starting'

// joshuafolkken/kit#9263: a handed-off run is starting while its process is alive and its lane unclaimed.

const LANE = { issue: '9263', directory: '/lanes/9263' }
const STARTED_AT = '2026-12-01T09:00:00.000Z'
const BEFORE = '2026-12-01T08:59:59.000Z'
const LANE_PHASE = 'lane-phase'
const RUN = { keyword: 'fullrun', started_ms: Date.parse(STARTED_AT) }

function event(kind: string, at = STARTED_AT, issue = LANE.issue): RunEvent {
	return { pos: 1, at, kind, text: `#${issue} implement` }
}

function starting_beside(...events: ReadonlyArray<RunEvent>): unknown {
	vi.mocked(run_event_tail.read_events).mockReturnValue(events)

	return lane_starting.run_of(LANE, [])
}

beforeEach(() => {
	vi.spyOn(lane_single_hold, 'is_unclaimed').mockReturnValue(true)
	vi.spyOn(lane_handed_child, 'run_in').mockReturnValue(RUN)
	vi.spyOn(git_directory, 'resolve_git_directory').mockReturnValue('/repo/.git')
	vi.spyOn(run_event_tail, 'read_events').mockReturnValue([])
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

	it('answers none when no run is alive, without reading the events', () => {
		vi.mocked(lane_handed_child.run_in).mockReturnValue(undefined)

		expect(lane_starting.run_of(LANE, [])).toBeUndefined()
		expect(run_event_tail.read_events).not.toHaveBeenCalled()
	})

	it('answers the run of a lane whose shared git directory does not resolve', () => {
		vi.mocked(git_directory.resolve_git_directory).mockReturnValue(undefined)

		expect(lane_starting.run_of(LANE, [])).toStrictEqual(RUN)
	})
})

describe('lane_starting.run_of — a run that claimed and released its lane', () => {
	it.each([LANE_PHASE, 'cut', 'ship-launch', 'park', 'merge'])(
		'answers none after its %s event',
		(kind) => {
			expect(starting_beside(event(kind))).toBeUndefined()
		},
	)

	it.each(['plan', 'filed', 'child-launch'])(
		'still answers it after a %s event, which needs no claim',
		(kind) => {
			expect(starting_beside(event(kind))).toStrictEqual(RUN)
		},
	)

	it('still answers it beside an earlier run’s event and another issue’s', () => {
		const others = [event(LANE_PHASE, BEFORE), event(LANE_PHASE, STARTED_AT, '9264')]

		expect(starting_beside(...others)).toStrictEqual(RUN)
	})
})
