import { describe, expect, it } from 'vitest'
import { run_board_wire_diff } from './run-board-wire-diff'
import { run_board_wire_fixture } from './run-board-wire-fixture'
import { run_board_wire_keyed, type WireLists } from './run-board-wire-keyed'
import { run_board_wire_rows } from './run-board-wire-rows'

// joshuafolkken/kit#9182: a list of rows crosses as its rows by key beside `<list>_order`, so a change
// says a changed row by its key alone, an appended row whole with the order, and a gone row `null`.

const { lists_of, layout_of, list_at, entries_of } = run_board_wire_keyed
const { LAYOUT, ROWS, crossed, row_of } = run_board_wire_fixture
const { trimmed } = run_board_wire_rows
const APPENDED = 99
const KEYS = ['b', 'a']

function lists(layout: typeof LAYOUT): WireLists {
	return crossed(lists_of(trimmed(layout))) as WireLists
}

describe('run_board_wire_keyed — a list by key', () => {
	it('reads every list back in its order from its rows by key', () => {
		const back = layout_of(lists(LAYOUT))

		expect(crossed(back)).toStrictEqual(crossed(trimmed(LAYOUT)))
	})

	it('reads no layout where no active list was sent', () => {
		expect(layout_of({})).toBeUndefined()
		expect(lists_of(undefined)).toStrictEqual({})
	})

	it('lays a list under its name and its keys in order beside it', () => {
		expect(
			entries_of('throughput', [{ label: 'b' }, { label: 'a' }], (row) => row.label),
		).toStrictEqual([
			['throughput', { b: { label: 'b' }, a: { label: 'a' } }],
			['throughput_order', KEYS],
		])
		expect(list_at({ a: 1, b: 2 }, KEYS)).toStrictEqual([2, 1])
		expect(list_at({ a: 1 }, undefined)).toBeUndefined()
	})
})

describe('run_board_wire_keyed — what a change says of a list', () => {
	it('says a changed row by its key and only its changed field', () => {
		const renamed = { ...LAYOUT, active: [row_of(1, { title: 'Renamed' }), ...ROWS.slice(1)] }

		expect(run_board_wire_diff.diff(lists(LAYOUT), lists(renamed))).toStrictEqual({
			active: { 1: { title: 'Renamed' } },
		})
	})

	it('says an appended row whole and the order whole', () => {
		const grown = { ...LAYOUT, people: [...LAYOUT.people, row_of(APPENDED)] }
		const change = run_board_wire_diff.diff(lists(LAYOUT), lists(grown))

		expect(change).toStrictEqual({
			people: { [APPENDED]: crossed(trimmed(grown).people.at(-1)) },
			people_order: grown.people.map((row) => row.number),
		})
	})

	it('says a gone row as null', () => {
		const shrunk = { ...LAYOUT, active: ROWS.slice(1) }
		const change = run_board_wire_diff.diff(lists(LAYOUT), lists(shrunk))

		// The change crosses as JSON, where a gone row is said with JSON's null.
		expect(JSON.stringify(change?.['active'])).toBe('{"1":null}')
	})
})
