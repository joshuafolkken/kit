import { describe, expect, it } from 'vitest'
import { run_event_kind } from './run-event-kind'
import { run_event_stream } from './run-event-stream'

const { DISPOSABLE_KINDS, EVENT_KIND, EVENT_KINDS, TRACE_KINDS } = run_event_kind

describe('run_event_kind', () => {
	it('names every kind once', () => {
		expect(new Set(EVENT_KINDS).size).toBe(Object.keys(EVENT_KIND).length)
	})

	it('traces and disposes of kinds the stream carries only', () => {
		const kinds = new Set(EVENT_KINDS)

		const named = [...TRACE_KINDS, ...DISPOSABLE_KINDS]

		expect(named.filter((kind) => !kinds.has(kind))).toStrictEqual([])
	})

	it('rolls off first only kinds the position readers skip', () => {
		expect([...DISPOSABLE_KINDS].filter((kind) => !TRACE_KINDS.has(kind))).toStrictEqual([])
	})

	it('keeps what the run found and how far a child got past the heartbeats', () => {
		const found = [EVENT_KIND.FILED, EVENT_KIND.NOTE, EVENT_KIND.LANE_PHASE]

		expect(found.map((kind) => [TRACE_KINDS.has(kind), DISPOSABLE_KINDS.has(kind)])).toStrictEqual([
			[true, false],
			[true, false],
			[true, false],
		])
	})

	it('reads every position kind as a position', () => {
		const positions = [EVENT_KIND.PLAN, EVENT_KIND.MERGE, EVENT_KIND.STOP, EVENT_KIND.SHIP_STOP]

		expect(positions.filter((kind) => TRACE_KINDS.has(kind))).toStrictEqual([])
	})

	it('is the enumeration the stream writes by', () => {
		expect(run_event_stream.EVENT_KIND).toBe(EVENT_KIND)
	})
})
