import type { DisplayHeader } from '#scripts/run/board/run-board-display'
import { describe, expect, it } from 'vitest'
import { run_board_wire } from './run-board-wire'
import { run_board_wire_fields, type Decision } from './run-board-wire-fields'
import { run_board_wire_fixture } from './run-board-wire-fixture'

// joshuafolkken/kit#9182: the allow-list decides every field of a round by name, and only the fields it
// sends reach the payload.

const { DISPLAY, HEADER, HEADER_SENT, DISPLAY_SENT, POSTED, ROUND, picked } = run_board_wire_fields
const { bare, framed_round } = run_board_wire_fixture

// The fields that stay behind with no namesake on the wire: what moves with the clock, the run's raw
// read and the worker's own sound bookkeeping.
const KEPT_BEHIND: ReadonlyArray<string> = [
	'now_ms',
	'local',
	'read_ms',
	'idle_since',
	'known',
	'closed',
	'closed_asked',
	'in_flight',
	'carried',
	'sound_snapshot',
	'sound_pending',
]

// Every name used as a key anywhere in `value`.
function keys_in(value: unknown): Set<string> {
	const found = new Set<string>()

	JSON.stringify(value, (key, field: unknown) => {
		found.add(key)

		return field
	})

	return found
}

describe('run_board_wire_fields — every field decided', () => {
	it('decides every field a real round, its data, its frame and its header carry', async () => {
		const round = await framed_round()
		const { data, display } = round

		expect(Object.keys(ROUND)).toStrictEqual(expect.arrayContaining(Object.keys(round)))
		expect(Object.keys(POSTED)).toStrictEqual(expect.arrayContaining(Object.keys(data ?? {})))
		expect(Object.keys(DISPLAY)).toStrictEqual(expect.arrayContaining(Object.keys(display ?? {})))
		expect(Object.keys(HEADER)).toStrictEqual(
			expect.arrayContaining(Object.keys(display?.header ?? {})),
		)
	})

	it('fails the type check on a header field left without a decision', () => {
		const undecided: Omit<typeof HEADER, 'now_ms'> = HEADER

		// @ts-expect-error -- a header field with no decision is refused by the allow-list's type
		const checked: Record<keyof DisplayHeader, Decision> = undecided

		expect(checked).toBe(HEADER)
	})

	it('sends the names decided sent and no other', () => {
		expect(HEADER_SENT).not.toContain('now_ms')
		expect(HEADER_SENT).toContain('layout')
		expect(DISPLAY_SENT).not.toContain('carried')
		expect(DISPLAY_SENT).not.toContain('cue')
	})

	it('picks the named fields of a value alone', () => {
		expect(picked({ a: 1, b: 2, c: 3 }, ['a', 'c'])).toStrictEqual({ a: 1, c: 3 })
	})
})

describe('run_board_wire.project — the payload carries only allowed names', () => {
	it('carries no field the allow-list keeps behind', async () => {
		const projection = run_board_wire.project(await framed_round(), undefined, bare)
		const names = keys_in(projection)

		expect(KEPT_BEHIND.filter((name) => names.has(name))).toStrictEqual([])
	})
})
