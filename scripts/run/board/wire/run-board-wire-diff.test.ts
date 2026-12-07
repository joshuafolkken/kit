import { describe, expect, it } from 'vitest'
import { run_board_wire_diff } from './run-board-wire-diff'

// joshuafolkken/kit#9182: what changed between two projections, said as a merge patch — a gone field
// `null`, a changed list whole — laid back over the previous projection gives the next.

const { diff, is_fields, merge, plain } = run_board_wire_diff

describe('run_board_wire_diff — diff and merge', () => {
	it('merges a change into the next value, a gone field said as null', () => {
		const previous = { a: 1, b: { c: 2, d: [1, 2] }, e: 'x' }
		const next = { a: 1, b: { c: 3, d: [1] }, f: true }
		const change = diff(previous, next)

		expect(JSON.stringify(change)).toBe('{"b":{"c":3,"d":[1]},"f":true,"e":null}')
		// A change keeps its `null`, so it crosses as a copy of itself, not through `plain`.
		const received = structuredClone(change)

		expect(merge(previous, received)).toStrictEqual(next)
	})

	it('says nothing where nothing changed', () => {
		expect(diff({ a: [1] }, { a: [1] })).toBeUndefined()
	})

	it('says the whole value where there was none before', () => {
		expect(diff(undefined, { a: 1 })).toStrictEqual({ a: 1 })
	})

	it('leaves the previous value untouched by a merge', () => {
		const previous = { a: { b: 1 } }

		merge(previous, { a: { b: 2 } })

		expect(previous).toStrictEqual({ a: { b: 1 } })
	})
})

describe('run_board_wire_diff — plain', () => {
	it('leaves every undefined field out', () => {
		expect(plain({ a: undefined, b: [{ c: undefined, d: 1 }] })).toStrictEqual({ b: [{ d: 1 }] })
	})

	it('refuses a value JSON cannot say as it is, naming where it stands', () => {
		expect(() => plain({ a: new Map() })).toThrow('round.a')
		expect(() => plain({ a: [new Set()] })).toThrow('round.a.0')
		expect(() => plain({ a: NaN })).toThrow('round.a')
	})

	it('tells a field object from a list and from null', () => {
		expect(is_fields({})).toBe(true)
		expect(is_fields([])).toBe(false)
		expect(is_fields(JSON.parse('null'))).toBe(false)
	})
})
