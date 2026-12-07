import { run_board_frame_fixture } from '#scripts/run/board/run-board-frame-fixture'
import { run_board_preparing, type Failure } from '#scripts/run/board/run-board-preparing'
import type { TypingLine } from '#scripts/run/board/run-board-type-rows'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

// A themed board's frames for the tests of an effect held for its sound: the base, the theme layer and
// the preparing mark stacked as the live board stacks them (`run-board-spin.ts` → `layers_of`), over a
// run whose sounds wait on a preparer the test answers.

const { VIEW, base_canvas, ticking_run } = run_board_theme_layer_fixture
const { TICK_MS } = run_board_theme_host_state
const ORIGIN_MS = 10_000
const ARRIVAL_TICK = 2
const ROW_TEXT = 'abcdefghij'
const ROW_KEY = 'lanes:8899'
const PROGRESS_KEY = 'now:#8897'
const LANE_PLACE = { index: 14, row: 15 }
const NOW_PLACE = { index: 2, row: 3 }

function at_tick(tick: number): number {
	return ORIGIN_MS + tick * TICK_MS
}

// The typing line `key` starts at `tick`: the lane's ROW, or the now line's PROGRESS.
function typing_line(key: string, tick: number): TypingLine {
	const place = key === ROW_KEY ? LANE_PLACE : NOW_PLACE

	return { key, ...place, text: ROW_TEXT, prefix_columns: 0, start_ms: at_tick(tick) }
}

interface Waiting {
	run: ThemeRun
	answer: () => void
}

// The board's sounds: each `missing` from the store and asked of a preparer, all `stored`, or a run
// that carries no waits (`unprepared`, as with the sound off), where nothing waits.
type Store = 'missing' | 'stored' | 'unprepared'

function waits_of(
	store: Store,
	is_answered: () => boolean,
	answered: Promise<void>,
): ThemeRun['waits'] {
	if (store === 'unprepared') return undefined
	const is_missing = store === 'missing'

	return {
		wait_event: () => (is_missing ? is_answered : undefined),
		wait_part: async () => {
			if (is_missing) await answered
		},
	}
}

// A run whose sounds, where `store` has them missing, wait on the preparer until `answer` — ready or
// failed alike, an answer.
function waiting_run(store: Store = 'missing'): Waiting {
	const run = ticking_run(ORIGIN_MS)
	const state = { is_answered: false, open: (): void => undefined }
	const answered = new Promise<void>((resolve) => {
		state.open = resolve
	})

	run.waits = waits_of(store, () => state.is_answered, answered)

	return {
		run,
		answer: () => {
			state.is_answered = true
			state.open()
		},
	}
}

function demo_of(): Waiting {
	const waiting = waiting_run()

	run_board_theme_run.enter_demo(waiting.run)

	return waiting
}

// One frame of the board at `tick`, its lines: the base, the theme layer, the mark — telling of
// `failure`, a showing's, where one is given.
function frame(run: ThemeRun, tick: number, failure?: Failure): Array<string> {
	const canvas = base_canvas()
	const mark = run_board_preparing.layer(
		run_board_preparing.mark_of(),
		() => false,
		() => failure,
		() => run_board_theme_held.is_holding(run),
	)

	run_board_theme_layer.theme_layer(run, VIEW).draw(canvas, at_tick(tick))
	mark.draw(canvas, at_tick(tick))

	return run_board_frame_fixture.lines_of(canvas)
}

function is_marked(lines: ReadonlyArray<string>): boolean {
	return lines.some((line) => line.includes(run_board_preparing.WORDS))
}

// Whether each frame from `from`, `count` of them, shows the mark.
function marks(run: ThemeRun, from: number, count: number): Array<boolean> {
	return Array.from({ length: count }, (_, index) => is_marked(frame(run, from + index)))
}

function all(is_on: boolean, count: number): Array<boolean> {
	return Array.from({ length: count }, () => is_on)
}

const run_board_theme_held_fixture = {
	ARRIVAL_TICK,
	PROGRESS_KEY,
	ROW_KEY,
	ROW_TEXT,
	TICK_MS,
	all,
	at_tick,
	demo_of,
	frame,
	is_marked,
	marks,
	typing_line,
	waiting_run,
}

export { run_board_theme_held_fixture }
