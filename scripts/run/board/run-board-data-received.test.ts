import { describe, expect, it } from 'vitest'
import { run_board_data } from './run-board-data'
import { run_board_data_received } from './run-board-data-received'
import { run_board_fixture } from './run-board-fixture'
import { run_board_gather, type GatherRead } from './run-board-gather'
import { run_board_state } from './run-board-state'

const { LOCAL, START } = run_board_fixture
const { FRESH_DATA, FRESH_STATE, FRESH_VIEW } = run_board_state
const { received, view_for } = run_board_data_received
const READ: GatherRead = {
	...run_board_gather.read_of(run_board_gather.FRESH_GATHER),
	local: LOCAL,
}
const NEXT_RUN_MS = START + 60_000
const POSTED = run_board_data.posted({ ...FRESH_DATA, run_started_ms: START })

describe('run_board_data_received.received', () => {
	it('lays the posted data over the reads it was posted beside', () => {
		const data = received(POSTED, READ)

		expect(data).toMatchObject({ local: LOCAL, run_started_ms: START })
		expect(data).not.toHaveProperty('in_flight')
	})

	it('holds each read the worker still waits on, answering nothing', () => {
		const data = received({ ...POSTED, in_flight: ['plan_fetch', 'rate_limit_fetch'] }, READ)

		expect(data.plan_fetch?.answer()).toBeUndefined()
		expect([data.plan_fetch, data.rate_limit_fetch].every(Boolean)).toBe(true)
		expect([data.closed_fetch, data.thanks_fetch, data.pinned_fetch]).toStrictEqual([
			undefined,
			undefined,
			undefined,
		])
	})
})

describe('run_board_data_received.view_for', () => {
	it('keeps the frame of the same run', () => {
		const state = { ...FRESH_STATE, run_started_ms: START, spots: [] }

		expect(view_for(state, { ...FRESH_DATA, run_started_ms: START })).toBe(state)
	})

	it('drops the frame of a different run', () => {
		const state = { ...FRESH_STATE, run_started_ms: START }

		expect(view_for(state, { ...FRESH_DATA, run_started_ms: NEXT_RUN_MS })).toBe(FRESH_VIEW)
	})

	// joshuafolkken/kit#9263: a run's start moves when it claims its lane.
	it('keeps the frame of a run that claimed its lane since', () => {
		const state = { ...FRESH_STATE, run_started_ms: START }
		const data = { ...FRESH_DATA, run_started_ms: NEXT_RUN_MS, starting_ms: START }

		expect(view_for(state, data)).toBe(state)
	})

	it('drops a frame drawn with no run when a run that never started elsewhere begins', () => {
		const data = { ...FRESH_DATA, run_started_ms: START, starting_ms: undefined }

		expect(view_for(FRESH_STATE, data)).toBe(FRESH_VIEW)
	})
})
