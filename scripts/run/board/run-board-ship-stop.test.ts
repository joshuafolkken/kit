import { lane_child_record } from '#scripts/lane/lane-child-record'
import { run_ship_detach } from '#scripts/run/ship/run-ship-detach'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_ship_stop } from './run-board-ship-stop'

// joshuafolkken/kit#9308: a handed-off run whose detached ship stopped is drawn stopped from the
// ship's result, since it keeps no hold.

const ISSUE = '9216'
const REPOSITORY = '/repo/.git'
const LAUNCHED_AT = 1_700_000_000_000
const LANE = { issue: ISSUE, directory: '/lanes/9216' }
const NO_ROWS: [] = []

type ShipResult = 'running' | 'success' | 'failed' | 'abnormal'

function ship_with(result: ShipResult, launched_at: number | undefined = LAUNCHED_AT): void {
	vi.spyOn(run_ship_detach, 'read_result').mockReturnValue({
		launch_id: 'launch',
		launched_at,
		result,
	})
}

beforeEach(() => {
	vi.spyOn(lane_child_record, 'handed_keyword').mockReturnValue('fullrun')
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_ship_stop.span_of — a stopped ship', () => {
	it.each(['failed', 'abnormal'] as const)('draws a %s ship stopped at its launch', (result) => {
		ship_with(result)

		expect(run_board_ship_stop.span_of(LANE, REPOSITORY, NO_ROWS)).toStrictEqual({
			invocation: `fullrun #${ISSUE}`,
			started_ms: LAUNCHED_AT,
			ended_ms: LAUNCHED_AT,
		})
	})

	it('reads the record from the shared repository', () => {
		ship_with('failed')
		run_board_ship_stop.span_of(LANE, REPOSITORY, NO_ROWS)

		expect(lane_child_record.handed_keyword).toHaveBeenCalledWith(REPOSITORY, ISSUE)
		expect(run_ship_detach.read_result).toHaveBeenCalledWith(REPOSITORY, ISSUE, undefined)
	})
})

describe('run_board_ship_stop.span_of — a running ship', () => {
	it('draws a running ship in progress from its launch', () => {
		ship_with('running')

		expect(run_board_ship_stop.span_of(LANE, REPOSITORY, NO_ROWS)).toStrictEqual({
			invocation: `fullrun #${ISSUE}`,
			started_ms: LAUNCHED_AT,
			ended_ms: undefined,
		})
	})
})

describe('run_board_ship_stop.span_of — nothing to draw', () => {
	it('draws nothing for a success ship', () => {
		ship_with('success')

		expect(run_board_ship_stop.span_of(LANE, REPOSITORY, NO_ROWS)).toBeUndefined()
	})

	it('draws nothing without a ship record', () => {
		vi.spyOn(run_ship_detach, 'read_result').mockReturnValue(undefined)

		expect(run_board_ship_stop.span_of(LANE, REPOSITORY, NO_ROWS)).toBeUndefined()
	})

	it('draws nothing for a lane never handed off', () => {
		vi.mocked(lane_child_record.handed_keyword).mockReturnValue(undefined)
		ship_with('failed')

		expect(run_board_ship_stop.span_of(LANE, REPOSITORY, NO_ROWS)).toBeUndefined()
	})

	it('draws nothing for a record with no launch moment', () => {
		vi.spyOn(run_ship_detach, 'read_result').mockReturnValue({
			launch_id: 'launch',
			result: 'failed',
		})

		expect(run_board_ship_stop.span_of(LANE, REPOSITORY, NO_ROWS)).toBeUndefined()
	})
})
