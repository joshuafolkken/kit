import type { TypingLine } from '#scripts/run/board/run-board-type-rows'
import type { TypingSound } from '#scripts/run/board/sound/run-board-sound-typing'
import { describe, expect, it, vi, type Mock } from 'vitest'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

// A ROW whose sound a preparer still renders, on the board's frames: held as it arrives, it starts on
// the frame drawn once its sound is answered — its effect from that frame's tick, its sound started on
// that same frame, once (joshuafolkken/kit#9399 Q1).

const { VIEW, base_canvas, ticking_run } = run_board_theme_layer_fixture
const { TICK_MS } = run_board_theme_host_state
const ORIGIN_MS = 10_000
const ARRIVAL_TICK = 2
const RELEASE_TICK = 6
const ROW_TEXT = 'abcdefghij'
const BOARD = { is_on: false, left_ms: 0 }

function at_tick(tick: number): number {
	return ORIGIN_MS + tick * TICK_MS
}

function row_line(): TypingLine {
	const start_ms = at_tick(ARRIVAL_TICK)

	return { key: 'lanes:9399', index: 14, row: 15, text: ROW_TEXT, prefix_columns: 0, start_ms }
}

// A board whose ROW sound waits on the preparer until the test answers it.
interface Waiting {
	run: ThemeRun
	answer: () => void
}

function waiting_run(): Waiting {
	const run = ticking_run(ORIGIN_MS)
	const state = { is_answered: false }

	function is_answered(): boolean {
		return state.is_answered
	}

	run.waits = { wait_event: () => is_answered }

	return {
		run,
		answer: () => {
			state.is_answered = true
		},
	}
}

interface Trill {
	set: Mock<TypingSound['set']>
	event: Mock<NonNullable<TypingSound['event']>>
}

// One frame of the board at `tick`: the theme layer drawn, then the frame's sounds started.
function frame(run: ThemeRun, trill: Trill, tick: number): void {
	run_board_theme_layer.theme_layer(run, VIEW).draw(base_canvas(), at_tick(tick))
	run_board_theme_layer.after_frame(run, trill, at_tick(tick), BOARD)
}

// The row's effect on the timeline at `tick`: its start tick, none while it is not on it.
function row_start(run: ThemeRun, tick: number): number | undefined {
	return run_board_theme_run.timeline_at(run, tick).row.at(0)?.start
}

// The board's frames up to the row's arrival and the one after, the row held meanwhile.
function arrived(run: ThemeRun, trill: Trill): void {
	frame(run, trill, 0)
	run_board_theme_held.observe(run, [row_line()], at_tick(ARRIVAL_TICK))

	for (const tick of [ARRIVAL_TICK, ARRIVAL_TICK + 1]) frame(run, trill, tick)
}

describe('run_board_theme_layer — a held ROW on the board’s frames', () => {
	it('starts its effect and its sound together on the frame it is released on', () => {
		const { run, answer } = waiting_run()
		const trill: Trill = {
			set: vi.fn<TypingSound['set']>(),
			event: vi.fn<NonNullable<TypingSound['event']>>(),
		}

		arrived(run, trill)
		expect([row_start(run, ARRIVAL_TICK + 1), trill.event.mock.calls]).toStrictEqual([
			undefined,
			[],
		])
		answer()
		frame(run, trill, RELEASE_TICK)
		expect(row_start(run, RELEASE_TICK)).toBe(RELEASE_TICK)
		expect(trill.event.mock.calls).toStrictEqual([['row', ROW_TEXT.length, ROW_TEXT]])
		frame(run, trill, RELEASE_TICK + 1)

		expect(trill.event).toHaveBeenCalledOnce()
	})
})
