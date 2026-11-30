import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vitest'
import { run_board_machine_line, type MachineGauges } from './run-board-machine-line'

// The machine line drawn from gauges already read: each gauge's figure and bar, none where it was not
// read; and a percent gauge carried across the wire cut to a tenth, drawing the same line
// (joshuafolkken/kit#9182).

const { carried, line_of, percent_text, rate_text } = run_board_machine_line
const NONE: MachineGauges = {
	cpu_percent: undefined,
	memory_percent: undefined,
	swap_mb_per_s: undefined,
	memory_pressure: undefined,
}
const HALF = 50
const SLOW_RATE = 0.4
const FAST_RATE = 12.6

// The line without its colors, as a person reads it.
function seen(line: string | undefined): string | undefined {
	return line === undefined ? undefined : stripVTControlCharacters(line)
}

describe('run_board_machine_line.line_of', () => {
	it('draws no line where not one gauge was read', () => {
		expect(line_of(undefined)).toBeUndefined()
		expect(line_of(NONE)).toBeUndefined()
	})

	it('draws each gauge read, its figure before its bar', () => {
		const line = seen(line_of({ ...NONE, cpu_percent: HALF }))

		expect(line).toContain(' 50%')
		expect(line).not.toContain('M/s')
	})

	it('writes a percent padded to its widest and a slow rate with a decimal', () => {
		expect(percent_text(HALF)).toBe(' 50%')
		expect(rate_text(SLOW_RATE)).toBe('0.4M/s')
		expect(rate_text(FAST_RATE)).toBe('13M/s')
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

		expect(carried(gauges)).toStrictEqual({
			cpu_percent: 55.9,
			memory_percent: 57.4,
			swap_mb_per_s: 0.123456,
			memory_pressure: 1,
		})
		expect(carried(undefined)).toBeUndefined()
	})

	it('draws the same machine line from the carried gauges', () => {
		const gauges = {
			cpu_percent: 57.49999999999999,
			memory_percent: 89.999,
			swap_mb_per_s: undefined,
			memory_pressure: undefined,
		}

		expect(line_of(carried(gauges))).toBe(line_of(gauges))
	})
})
