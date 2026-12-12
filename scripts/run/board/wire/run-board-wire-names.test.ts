import { describe, expect, it } from 'vitest'
import { run_board_wire } from './run-board-wire'
import { run_board_wire_fixture } from './run-board-wire-fixture'
import { run_board_wire_names } from './run-board-wire-names'

// joshuafolkken/kit#9182: no field at a projected round's top takes a name a message keeps for itself,
// and the machine's samples are told apart from the rest by name.

const { has_no_reserved_name, is_fast } = run_board_wire_names
const RESERVED: ReadonlySet<string> = new Set(['launch', 'seq', 'type', 'version'])

describe('run_board_wire_names', () => {
	it('holds the type check that no round field is named as a message field', () => {
		expect(has_no_reserved_name).toBe(true)
	})

	it('leaves every name a message keeps for itself off a real projection', async () => {
		const round = await run_board_wire_fixture.framed_round()
		const projection = run_board_wire.project(round, undefined, run_board_wire_fixture.bare)

		expect(Object.keys(projection).filter((name) => RESERVED.has(name))).toStrictEqual([])
	})

	it('tells the machine samples from the slow fields', () => {
		expect(is_fast('cpu_percent')).toBe(true)
		expect(is_fast('budget_waits')).toBe(true)
		expect(is_fast('is_posted')).toBe(false)
		expect(is_fast('active')).toBe(false)
	})

	it('reads no inherited name as a sample', () => {
		expect(is_fast('toString')).toBe(false)
	})
})
