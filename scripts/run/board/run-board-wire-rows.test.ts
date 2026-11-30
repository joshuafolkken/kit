import { describe, expect, it } from 'vitest'
import type { BoardLayout, BoardRow } from './run-board-layout-types'
import { run_board_machine_line } from './run-board-machine-line'
import { run_board_wire_diff } from './run-board-wire-diff'
import { run_board_wire_keyed } from './run-board-wire-keyed'
import { run_board_wire_rows } from './run-board-wire-rows'

// joshuafolkken/kit#9182: a row crosses the wire without its empty `waits` and without a `status.state`
// that repeats its `state`, and comes back as it left; a percent gauge crosses cut to a tenth.

const { restored, trimmed } = run_board_wire_rows

function row_of(number: number, extra: Partial<BoardRow> = {}): BoardRow {
	return {
		number,
		title: `Issue ${String(number)}`,
		kind: undefined,
		state: 'running',
		status: { state: 'running', started_ms: 1 },
		waits: [],
		...extra,
	}
}

const ROWS: ReadonlyArray<BoardRow> = [
	row_of(1),
	row_of(2, { waits: ['#9'] }),
	row_of(3, { state: 'waiting', status: undefined }),
	row_of(4, { state: 'human', status: { state: 'parked', started_ms: 2 } }),
]
const LAYOUT: BoardLayout = {
	active: ROWS,
	queued: [
		{ kind: 'row', row: row_of(5) },
		{ kind: 'epic', epic: 6, title: 'Epic', rows: [...ROWS] },
	],
	people: [row_of(7, { state: 'human' })],
	unreached: ROWS,
	blockers: [row_of(8)],
	earlier: ROWS,
	singles: [{ name: 'fullrun', row: row_of(9) }],
}

// The value as it crosses the wire, its undefined fields left out.
function crossed<T>(value: T): unknown {
	return structuredClone(run_board_wire_diff.plain(value))
}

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

describe('run_board_wire_keyed', () => {
	it('reads every list back in its order from its rows by key', () => {
		const lists = crossed(run_board_wire_keyed.lists_of(trimmed(LAYOUT)))
		const back = run_board_wire_keyed.layout_of(
			lists as ReturnType<typeof run_board_wire_keyed.lists_of>,
		)

		expect(crossed(back)).toStrictEqual(crossed(trimmed(LAYOUT)))
	})

	// The diff takes projections as they cross, `plain` (`run-board-wire-diff.ts`).
	it('says a changed row by its key and only its changed field', () => {
		const renamed = { ...LAYOUT, active: [row_of(1, { title: 'Renamed' }), ...ROWS.slice(1)] }
		const before = crossed(run_board_wire_keyed.lists_of(trimmed(LAYOUT)))
		const after = crossed(run_board_wire_keyed.lists_of(trimmed(renamed))) as object

		expect(run_board_wire_diff.diff(before, after)).toStrictEqual({
			active: { 1: { title: 'Renamed' } },
		})
	})
})

describe('run_board_wire_diff', () => {
	it('merges a change into the next value, a gone field said as null', () => {
		const previous = { a: 1, b: { c: 2, d: [1, 2] }, e: 'x' }
		const next = { a: 1, b: { c: 3, d: [1] }, f: true }
		const change = run_board_wire_diff.diff(previous, next)

		expect(JSON.stringify(change)).toBe('{"b":{"c":3,"d":[1]},"f":true,"e":null}')
		// A change keeps its `null`, so it crosses as a copy of itself, not through `plain`.
		const received = structuredClone(change)

		expect(run_board_wire_diff.merge(previous, received)).toStrictEqual(next)
	})

	it('says nothing where nothing changed', () => {
		expect(run_board_wire_diff.diff({ a: [1] }, { a: [1] })).toBeUndefined()
	})

	it('refuses a value JSON cannot say as it is', () => {
		expect(() => run_board_wire_diff.plain({ a: new Map() })).toThrow('round.a')
	})
})

describe('run_board_machine_line.carried', () => {
	it('cuts a percent gauge down to a tenth and keeps the swap rate whole', () => {
		const gauges = {
			cpu_percent: 55.900000000000006,
			memory_percent: 57.49999999999999,
			swap_mb_per_s: 0.123456,
			memory_pressure: 1,
		}

		expect(run_board_machine_line.carried(gauges)).toStrictEqual({
			cpu_percent: 55.9,
			memory_percent: 57.4,
			swap_mb_per_s: 0.123456,
			memory_pressure: 1,
		})
	})

	it('draws the same machine line from the carried gauges', () => {
		const gauges = {
			cpu_percent: 57.49999999999999,
			memory_percent: 89.999,
			swap_mb_per_s: undefined,
			memory_pressure: undefined,
		}

		expect(run_board_machine_line.line_of(run_board_machine_line.carried(gauges))).toBe(
			run_board_machine_line.line_of(gauges),
		)
	})
})
