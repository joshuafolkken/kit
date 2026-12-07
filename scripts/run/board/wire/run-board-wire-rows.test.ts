import type { BoardLayout } from '#scripts/run/board/run-board-layout-types'
import { describe, expect, it } from 'vitest'
import { run_board_wire_fixture } from './run-board-wire-fixture'
import { run_board_wire_rows } from './run-board-wire-rows'

// joshuafolkken/kit#9182: a row crosses the wire without its empty `waits` and without a `status.state`
// that repeats its `state`, and comes back as it left.

const { restored, trimmed } = run_board_wire_rows
const { LAYOUT, ROWS, crossed } = run_board_wire_fixture

describe('run_board_wire_rows', () => {
	it('leaves out an empty waits and a status state equal to the row state', () => {
		const [first] = trimmed(LAYOUT).active

		expect(first).not.toHaveProperty('waits')
		expect(first?.status).not.toHaveProperty('state')
	})

	it('keeps waits that name a blocker and a status state that differs', () => {
		const sent = trimmed(LAYOUT).active

		expect(sent[1]?.waits).toStrictEqual(['#9'])
		expect(sent[3]?.status?.state).toBe('parked')
	})

	it('restores every row list to the layout it was trimmed from', () => {
		const back = restored(crossed(trimmed(LAYOUT)) as ReturnType<typeof trimmed>)

		expect(crossed(back)).toStrictEqual(crossed(LAYOUT))
	})

	it('leaves out an optional list the layout leaves out', () => {
		const bare: BoardLayout = { active: ROWS, queued: [], people: [], unreached: [] }

		const back = restored(trimmed(bare))

		expect(Object.keys(back)).toStrictEqual(['active', 'queued', 'people', 'unreached'])
	})
})
