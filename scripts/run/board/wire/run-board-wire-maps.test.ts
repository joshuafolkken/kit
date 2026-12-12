import type { RunActivity } from '#scripts/run/board/run-board-activity'
import { describe, expect, it } from 'vitest'
import { run_board_wire_maps } from './run-board-wire-maps'

// joshuafolkken/kit#9182: every `Map` a round carries crosses as a plain object by its keys and is read
// back into the `Map` it was, an issue's number a number again; an absent map stays absent.

const maps = run_board_wire_maps
const ISSUE = 9182

// The value as JSON text says it, as a browser reads it off the socket.
function crossed<T>(value: T): T {
	const text = JSON.stringify(value)

	return JSON.parse(text) as T
}

describe('run_board_wire_maps', () => {
	it("reads an issue's findings back by number", () => {
		const found = new Map([[ISSUE, ['a finding']]]) as never
		const back = maps.found_in(crossed(maps.found_out(found)))

		expect(back).toStrictEqual(found)
		expect([...(back?.keys() ?? [])]).toStrictEqual([ISSUE])
	})

	it('reads each phase usual time back by its name', () => {
		const usual = new Map([['implement', 1]]) as never

		const sent = crossed(maps.usual_out(usual))

		expect(maps.usual_in(sent)).toStrictEqual(usual)
	})

	it('keeps an absent map absent', () => {
		expect(maps.found_out(undefined)).toBeUndefined()
		expect(maps.usual_in(undefined)).toBeUndefined()
		expect(maps.usages_in(undefined)).toBeUndefined()
		expect(maps.bands_out(undefined)).toBeUndefined()
	})

	it("reads the activity's lane events and checks back by issue, the rest as it was", () => {
		const activity = { is_stopped: false, last_event_ms: 1, lane_events: new Map([[ISSUE, 'x']]) }
		const back = maps.activity_in(crossed(maps.activity_out(activity as unknown as RunActivity)))

		expect(back.lane_events).toStrictEqual(activity.lane_events)
		expect(back.pr_checks).toBeUndefined()
		expect(back).toMatchObject({ is_stopped: false, last_event_ms: 1 })
	})
})
