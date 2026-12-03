import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_switch_mark } from './run-board-switch-mark'

// A theme switch timed to its first frame, its parts told apart, so `run:board --timing` and a served
// board's `?stats` say whether a slow switch was the board's own work or the thread kept waiting.

const PRESSED_MS = 1000
const FRAMED_MS = 1150
const FRAME_MS = 100
const COMPOSE_MS = 90
const CPU_AT_PRESS = 500
const CPU_AT_FRAME = 540

// The clock at `ms`, for the switch's press and its frame.
function at(ms: number): void {
	vi.spyOn(performance, 'now').mockReturnValue(ms)
}

// A switch to `theme` pressed at `PRESSED_MS` and its first frame written at `FRAMED_MS`.
function switched_and_framed(theme: string): void {
	at(PRESSED_MS)
	run_board_switch_mark.switched(theme)
	at(FRAMED_MS)
	run_board_switch_mark.framed(FRAME_MS, COMPOSE_MS)
}

afterEach(() => {
	run_board_switch_mark.reset()
	vi.restoreAllMocks()
})

describe('run_board_switch_mark', () => {
	it('says nothing before a switch, and a frame with no switch before it is no switch', () => {
		run_board_switch_mark.framed(FRAME_MS, COMPOSE_MS)

		expect(run_board_switch_mark.rows()).toStrictEqual([])
	})

	it('times a switch to its first frame, with the time before that frame, its compose and CPU', () => {
		const cpu = vi.fn().mockReturnValueOnce(CPU_AT_PRESS).mockReturnValueOnce(CPU_AT_FRAME)

		run_board_switch_mark.measure_cpu(cpu)
		switched_and_framed('rk800')

		expect(run_board_switch_mark.rows()).toStrictEqual([
			[run_board_switch_mark.ROW, 'max 150.0 · median 150.0 (n 1)'],
			['switch 1', '150.0 rk800 · before frame 50.0 · compose 90.0 · cpu 40.0'],
		])
	})

	it('ends a switch at its first frame only: the frames after it are no switch', () => {
		switched_and_framed('wopr')
		run_board_switch_mark.framed(FRAME_MS, COMPOSE_MS)

		expect(run_board_switch_mark.rows()[0]?.[1]).toMatch(/\(n 1\)$/u)
	})

	it('says no CPU where the board reads none, and tells a listener each switch', () => {
		const listener = vi.fn()

		run_board_switch_mark.listen(listener)
		switched_and_framed('trace')

		expect(run_board_switch_mark.rows()[1]?.[1]).toBe(
			'150.0 trace · before frame 50.0 · compose 90.0',
		)
		expect(listener).toHaveBeenCalledWith(expect.objectContaining({ theme: 'trace', ms: 150 }))
	})
})
