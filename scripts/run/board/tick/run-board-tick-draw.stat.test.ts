import { stripVTControlCharacters } from 'node:util'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import type { BoardPorts } from '#scripts/run/board/run-board-state'
import { run_board_timing_frames } from '#scripts/run/board/run-board-timing-frames'
import { run_board_theme_run } from '#scripts/run/board/theme/run-board-theme-run'
import { beforeEach, describe, expect, it } from 'vitest'
import { run_board_tick } from './run-board-tick'

// joshuafolkken/kit#9200: a frame drawn in demo mode says, on its stat row, the second of frames that
// closed by its own moment — the redraw over a run and the frame with no run alike.

const { LOCAL, START, drawn_from, harness } = run_board_fixture
const { FRESH_STATE, layout_for, tick } = run_board_tick
const SIZE = { rows: 15, columns: 80 }
const SECOND_MS = 1000
const SPAN_MS = 0.5
// What a second holding one frame and no lateness says.
const ONE_FRAME = '125 fps · 1 drawn · 0 lost · frame 0.5 ms (max 0.5)'

beforeEach(() => {
	run_board_timing_frames.reset_live()
	run_board_timing_frames.spanned(START - SECOND_MS, SPAN_MS)
})

// `ports` in demo mode over a pane of `SIZE`.
function in_demo(ports: BoardPorts): BoardPorts {
	const theme_run = run_board_theme_run.run_of('', () => undefined)

	run_board_theme_run.enter_demo(theme_run)

	return { ...ports, size: () => SIZE, theme_run }
}

function last_frame(frames: ReadonlyArray<string>): string {
	return stripVTControlCharacters(frames.at(-1) ?? '')
}

describe('run_board_tick_draw stat row at the frame’s moment', () => {
	it('says the second closed by a redraw over a run', () => {
		const { ports, frames } = harness(LOCAL, [])
		const state = { ...FRESH_STATE, run_started_ms: LOCAL.started_ms }

		drawn_from(
			state,
			LOCAL,
			{ ports: in_demo(ports), now_ms: START },
			layout_for(state, LOCAL, START),
		)

		expect(last_frame(frames)).toContain(ONE_FRAME)
	})

	it('says the second closed by the frame with no run', async () => {
		const { ports, frames } = harness(undefined, [])

		await tick(FRESH_STATE, in_demo(ports))

		expect(last_frame(frames)).toContain(ONE_FRAME)
	})
})
