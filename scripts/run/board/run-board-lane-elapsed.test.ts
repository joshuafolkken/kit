import { describe, expect, it } from 'vitest'
import { run_board_lane_elapsed } from './run-board-lane-elapsed'

const { elapsed_of, in_lane_ms } = run_board_lane_elapsed
const MINUTE = 60_000
const T0 = Date.parse('2026-10-22T10:00:00.000Z')
const OUTAGE_AT = T0 + 10 * MINUTE
const RELAUNCH_AT = T0 + 60 * MINUTE
const MERGE_AT = RELAUNCH_AT + 5 * MINUTE
const RELAUNCHED = [
	{ from_ms: T0, end_ms: OUTAGE_AT },
	{ from_ms: RELAUNCH_AT, end_ms: undefined },
]
const IN_LANE_MS = OUTAGE_AT - T0 + (MERGE_AT - RELAUNCH_AT)

describe('run_board_lane_elapsed.in_lane_ms', () => {
	it('counts nothing of a span that starts after the row ended', () => {
		const spans = [
			{ from_ms: T0, end_ms: OUTAGE_AT },
			{ from_ms: MERGE_AT, end_ms: undefined },
		]

		expect(in_lane_ms(spans, RELAUNCH_AT)).toBe(OUTAGE_AT - T0)
	})

	it('runs a span nothing took off the lanes until the next launch', () => {
		const restarted = [
			{ from_ms: T0, end_ms: undefined },
			{ from_ms: RELAUNCH_AT, end_ms: undefined },
		]

		expect(in_lane_ms(restarted, MERGE_AT)).toBe(MERGE_AT - T0)
	})
})

describe('run_board_lane_elapsed.elapsed_of', () => {
	it('times the spans, not the gap between them', () => {
		expect(elapsed_of(RELAUNCHED, T0, MERGE_AT)).toStrictEqual({
			elapsed_ms: IN_LANE_MS,
			excluded_ms: 0,
		})
	})

	it('times from the start where the launch rolled off the stream', () => {
		expect(elapsed_of([], RELAUNCH_AT, MERGE_AT).elapsed_ms).toBe(MERGE_AT - RELAUNCH_AT)
	})

	it('takes the host’s stops inside the spans out, and says how much', () => {
		const gap = { from_ms: T0 + MINUTE, to_ms: T0 + 2 * MINUTE }

		expect(elapsed_of(RELAUNCHED, T0, MERGE_AT, [gap])).toStrictEqual({
			elapsed_ms: IN_LANE_MS - MINUTE,
			excluded_ms: MINUTE,
		})
	})

	it('takes nothing out for a stop between the spans', () => {
		const gap = { from_ms: OUTAGE_AT + MINUTE, to_ms: OUTAGE_AT + 2 * MINUTE }

		expect(elapsed_of(RELAUNCHED, T0, MERGE_AT, [gap]).excluded_ms).toBe(0)
	})
})
