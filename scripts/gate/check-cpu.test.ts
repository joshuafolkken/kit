import type { RusageReader } from '#scripts/run/board/run-board-usage-rusage'
import { describe, expect, it } from 'vitest'
import { check_cpu } from './check-cpu'

// joshuafolkken/kit#4362: the gate ledger records each check's CPU so a weight can be re-measured.

const PID = 4362
const FIRST_CHECK_MS = 30_000
const SECOND_CHECK_MS = 12_000
const FOOTPRINT_BYTES = 0
const OWN_CPU_MS = 1000

// The gate's own CPU, pinned so the subtraction leaves exactly the step however long the runner takes
// between the reader's call and the subtraction (joshuafolkken/kit#8843: two live reads flaked on CI).
function pinned_own(): number {
	return OWN_CPU_MS
}

// A reader whose reaped-children time steps through `totals`, on top of the gate's pinned own usage.
function stepping_reader(totals: ReadonlyArray<number>): RusageReader {
	const readings = [...totals]

	return function read(): ReturnType<RusageReader> {
		const total = readings.shift()
		if (total === undefined) return undefined

		return { cpu_ms: total + OWN_CPU_MS, footprint_bytes: FOOTPRINT_BYTES }
	}
}

// A reader that can read no process, as the gate has where the platform offers none.
function unreadable_reader(): ReturnType<RusageReader> {
	return undefined
}

describe('check_cpu.check_cpu_reader', () => {
	it('gives each finished check the growth since the previous one finished', () => {
		const total = FIRST_CHECK_MS + SECOND_CHECK_MS
		const reader = stepping_reader([0, FIRST_CHECK_MS, total])
		const cpu = check_cpu.check_cpu_reader(reader, PID, pinned_own)

		expect(cpu()).toBe(FIRST_CHECK_MS)
		expect(cpu()).toBe(SECOND_CHECK_MS)
	})

	it('reads nothing where the gate has no reader', () => {
		// An explicit `undefined` would fall back to the live reader and read a real process (#10078).
		expect(check_cpu.check_cpu_reader(unreadable_reader, PID, pinned_own)()).toBeUndefined()
	})

	it('reads nothing where the gate could not be read at the baseline', () => {
		const cpu = check_cpu.check_cpu_reader(stepping_reader([]), PID, pinned_own)

		expect(cpu()).toBeUndefined()
	})
})
