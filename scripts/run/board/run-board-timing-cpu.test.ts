import { describe, expect, it } from 'vitest'
import type { DrawKind } from './run-board-state'
import { run_board_timing_cpu } from './run-board-timing-cpu'

// `run:board --timing` says each tick's and turn's CPU time beside its wall time, so a slow draw tells
// the board's own work from a thread kept waiting.

const TICK_CPU_MS = 12
const TURN_CPU_MS = 3
// The row of one tick that took `TICK_CPU_MS`.
const TICK_ROW: [string, string] = ['tick cpu', 'max 12.0 · median 12.0 (n 1)']

// A draw timer that runs the draw as it is, and the kinds it was asked to time.
function passing(kinds: Array<DrawKind>): <T>(kind: DrawKind, draw: () => T) => T {
	return function time<T>(kind: DrawKind, draw: () => T): T {
		kinds.push(kind)

		return draw()
	}
}

describe('run_board_timing_cpu.cpu_timed', () => {
	it('says each tick and turn’s CPU time, the draw timed as it was', () => {
		const kinds: Array<DrawKind> = []
		const cpu = { ms: 0 }
		const timed = run_board_timing_cpu.cpu_timed(passing(kinds), () => cpu.ms)

		timed.timer('tick', () => {
			cpu.ms += TICK_CPU_MS
		})
		timed.timer('turn', () => {
			cpu.ms += TURN_CPU_MS
		})
		timed.timer('base', () => {
			cpu.ms += TURN_CPU_MS
		})

		expect(kinds).toStrictEqual(['tick', 'turn', 'base'])
		expect(timed.rows()).toStrictEqual([TICK_ROW, ['turn cpu', 'max 3.0 · median 3.0 (n 1)']])
	})

	it('says nothing, and times as it was, where no CPU time can be read', () => {
		const time = passing([])
		const timed = run_board_timing_cpu.cpu_timed(time, undefined)

		expect(timed.timer).toBe(time)
		expect(timed.rows()).toStrictEqual([])
	})
})

describe('run_board_timing_cpu.cpu_timed — the draws kept', () => {
	it('keeps a draw that throws, and throws on', () => {
		const cpu = { ms: 0 }
		const timed = run_board_timing_cpu.cpu_timed(passing([]), () => cpu.ms)
		const failure = new Error('draw failed')

		expect(() =>
			timed.timer('tick', () => {
				cpu.ms += TICK_CPU_MS
				throw failure
			}),
		).toThrow(failure)
		expect(timed.rows()).toStrictEqual([TICK_ROW])
	})

	it('keeps the latest draws only, however long the board is timed', () => {
		const { HELD, KEEP } = run_board_timing_cpu
		const cpu = { ms: 0 }
		const timed = run_board_timing_cpu.cpu_timed(passing([]), () => cpu.ms)
		const draws = HELD + KEEP - 1

		// Each draw costs its own index in ms. Dropped to the latest KEEP at HELD, then grown back to one
		// short of HELD: the draws kept are KEEP to the last, so the latest is the max and the median is
		// their middle.
		for (let index = 0; index < draws; index += 1) {
			timed.timer('turn', () => {
				cpu.ms += index
			})
		}

		const latest = draws - 1
		const middle = (KEEP + latest) / 2

		expect(timed.rows()).toStrictEqual([
			[
				'turn cpu',
				`max ${latest.toFixed(1)} · median ${middle.toFixed(1)} (n ${String(HELD - 1)})`,
			],
		])
	})
})
