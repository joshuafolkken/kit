import { describe, expect, it } from 'vitest'
import {
	run_board_wire_message,
	type Change,
	type Hello,
	type Stop,
} from './run-board-wire-message'

// joshuafolkken/kit#9182: what a served board's server and a browser say — a hello carrying the wire
// version, the launch and the round beside its own names; a change, untyped, its count beside the part
// that changed.

const {
	STOP_KIND,
	WIRE_VERSION,
	change_text,
	hello_text,
	is_change,
	is_said,
	round_of,
	stop_text,
} = run_board_wire_message
const LAUNCH = { theme: '', icons: undefined, sound: true, folded: [] } as const
const SEQ = 4

describe('run_board_wire_message', () => {
	it('says a hello with the wire version, its count, the launch and the round beside them', () => {
		const hello = JSON.parse(hello_text({ seq: SEQ, launch: LAUNCH }, { is_posted: true })) as Hello

		expect(hello).toStrictEqual({
			type: 'hello',
			version: WIRE_VERSION,
			seq: SEQ,
			launch: { theme: '', sound: true, folded: [] },
			is_posted: true,
		})
		expect(is_said<Hello>(hello, 'hello')).toBe(true)
		expect(round_of(hello)).toStrictEqual({ is_posted: true })
	})

	it('reads no round off a hello sent before the server read one', () => {
		const hello = JSON.parse(hello_text({ seq: 0, launch: LAUNCH }, undefined)) as Hello

		expect(round_of(hello)).toBeUndefined()
	})

	it('says a change untyped, its count beside the part that changed', () => {
		const change = JSON.parse(change_text(SEQ, { read_error: 'x' })) as Change

		expect(is_change(change)).toBe(true)
		expect(is_said(change, 'hello')).toBe(false)
		expect(round_of(change)).toStrictEqual({ read_error: 'x' })
	})

	it('reads neither a hello nor a change off anything else', () => {
		expect(is_change({ type: 'pong', at: 1 })).toBe(false)
		expect(is_change({ read_error: 'x' })).toBe(false)
		expect(is_said('hello', 'hello')).toBe(false)
		expect(is_said([], 'hello')).toBe(false)
	})
})

// joshuafolkken/kit#9341: a clean stop's last message, nothing beside its kind, the wire version kept.
describe('run_board_wire_message — stop', () => {
	it('says a stop with nothing beside its kind, neither a change nor a hello', () => {
		const stop: unknown = JSON.parse(stop_text())

		expect(STOP_KIND).toBe('stop')
		expect(stop).toStrictEqual({ type: STOP_KIND })
		expect(is_said<Stop>(stop, STOP_KIND)).toBe(true)
		expect(is_said(stop, 'hello')).toBe(false)
		expect(is_change(stop)).toBe(false)
		expect(WIRE_VERSION).toBe(2)
	})
})
