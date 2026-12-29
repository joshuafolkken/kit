import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import type { TypingLine } from '#scripts/run/board/run-board-type-rows'
import { describe, expect, it, vi } from 'vitest'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import { run_board_theme_notice_sound } from './run-board-theme-notice-sound'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

const { ESC } = run_board_control_characters

// joshuafolkken/kit#8917: a themed board's event sounds play once as each event starts on the timeline
// drawn, on the first frame at or past its start however many ticks were skipped; an event begun before
// the run's first frame stays silent, and a part sounds once as it starts.

const { is_notice_started, sound_events, sound_part, warm_events } = run_board_theme_notice_sound
const { VIEW, base_canvas, ticking_run } = run_board_theme_layer_fixture
const { TICK_MS } = run_board_theme_host_state
const ORIGIN_MS = 10_000
const NOTICE_TICK = 5

type Timeline = NonNullable<ThemeRun['demo']>['timeline']

function at_tick(tick: number): number {
	return ORIGIN_MS + tick * TICK_MS
}

// A run showing `timeline`, as demo mode shows its own.
function showing(timeline: Timeline): ThemeRun {
	const run = ticking_run(ORIGIN_MS)

	run.demo = { timeline, entered: 'wopr' }

	return run
}

function notice_at(start: number, text = 'abc'): Timeline {
	return { notice: [{ start, text }], progress: [], row: [] }
}

const NOTHING: Timeline = { notice: [], progress: [], row: [] }

describe('run_board_theme_notice_sound.is_notice_started', () => {
	it('is true once per NOTICE, on the first frame at or past its start', () => {
		const run = showing(NOTHING)

		expect(is_notice_started(run, at_tick(0))).toBe(false)
		run.demo = { timeline: notice_at(NOTICE_TICK), entered: 'wopr' }

		expect(is_notice_started(run, at_tick(NOTICE_TICK - 1))).toBe(false)
		expect(is_notice_started(run, at_tick(NOTICE_TICK + 2))).toBe(true)
		expect(is_notice_started(run, at_tick(NOTICE_TICK + 3))).toBe(false)
	})

	it('is true for a NOTICE started in the tick a frame was already drawn in', () => {
		const run = showing(NOTHING)

		expect(is_notice_started(run, at_tick(NOTICE_TICK))).toBe(false)
		run.demo = { timeline: notice_at(NOTICE_TICK), entered: 'wopr' }

		expect(is_notice_started(run, at_tick(NOTICE_TICK))).toBe(true)
	})

	it('keeps a NOTICE begun before the run’s first frame silent', () => {
		const run = showing(notice_at(0))

		expect(is_notice_started(run, at_tick(NOTICE_TICK))).toBe(false)
	})
})

describe('run_board_theme_notice_sound.sound_events', () => {
	it('sounds each event once as it starts, with its text’s letters, its colors left out', () => {
		const run = showing(NOTHING)
		const trill = { event: vi.fn(), part: vi.fn() }

		sound_events(run, trill, at_tick(0))
		run.demo = {
			timeline: { notice: [], progress: [], row: [{ start: 2, text: `${ESC}[33m8917${ESC}[0m` }] },
			entered: 'wopr',
		}
		sound_events(run, trill, at_tick(3))
		sound_events(run, trill, at_tick(4))

		expect(trill.event.mock.calls).toStrictEqual([['row', 4, '8917']])
	})
})

const LIVE_TICK = 100
const DEMO_TICK = 120
const LEFT_TICK = 160
// The board's rows typed together: under the NOTICE the PROGRESS and the ROW show whole, no effect.
const BOARD_KEYS = ['notice:all calm', 'now:#8897', 'lanes:8899']

function typing(key: string, tick: number): TypingLine {
	return { key, index: 1, row: 2, text: 'abc', prefix_columns: 0, start_ms: at_tick(tick) }
}

function board_types(run: ThemeRun, keys: ReadonlyArray<string>, tick: number): void {
	const lines = keys.map((key) => typing(key, tick))

	run_board_theme_held.observe(run, lines, at_tick(tick))
}

// A run whose board typed its rows before its first frame, drawn on `LIVE_TICK`.
function live_run(): ThemeRun {
	const run = ticking_run(ORIGIN_MS)

	board_types(run, BOARD_KEYS, 2)
	sound_events(run, undefined, at_tick(LIVE_TICK))

	return run
}

// The events sounded over `run`'s frames in demo mode — entered, `in_demo` run between its two frames
// there — and on its first frame after demo mode is left.
function sounded_around_demo(run: ThemeRun, in_demo: () => void): Array<Array<unknown>> {
	const trill = { event: vi.fn(), part: vi.fn() }

	run_board_theme_run.enter_demo(run)
	sound_events(run, trill, at_tick(DEMO_TICK))
	in_demo()
	sound_events(run, trill, at_tick(DEMO_TICK + 2))
	run_board_theme_run.leave_demo(run)
	sound_events(run, trill, at_tick(LEFT_TICK))

	return trill.event.mock.calls
}

// Demo mode shows its own timeline and the board its own: an event already on the one shown again did
// not start on that frame, so entering and leaving demo mode sound nothing.
describe('run_board_theme_notice_sound.sound_events around demo mode', () => {
	it('sounds nothing as demo mode is entered and left, the board’s events begun before', () => {
		const calls = sounded_around_demo(live_run(), vi.fn())

		expect(calls).toStrictEqual([])
	})

	it('sounds a demo NOTICE as it starts, and nothing on leaving after it', () => {
		const run = live_run()
		const calls = sounded_around_demo(run, () => {
			run.demo = { timeline: notice_at(DEMO_TICK + 1), entered: 'wopr' }
		})

		expect(calls).toStrictEqual([['notice', 3, 'abc']])
	})

	it('keeps a NOTICE the board began in demo mode silent on leaving, the next one sounding', () => {
		const run = live_run()
		const trill = { event: vi.fn(), part: vi.fn() }
		const calls = sounded_around_demo(run, () => {
			board_types(run, ['notice:gate red'], DEMO_TICK + 1)
		})

		board_types(run, ['notice:later'], LEFT_TICK + 1)
		sound_events(run, trill, at_tick(LEFT_TICK + 2))

		expect(calls).toStrictEqual([])
		expect(trill.event.mock.calls).toStrictEqual([['notice', 3, 'abc']])
	})
})

describe('run_board_theme_notice_sound.sound_part', () => {
	it('sounds a part once as it starts, for its length', () => {
		const run = ticking_run(0)
		const trill = { part: vi.fn() }

		run_board_theme_layer.theme_layer(run, VIEW).draw(base_canvas(), 0)
		run.part = { name: 'ending', start_ms: 0 }
		sound_part(run, trill)
		sound_part(run, trill)

		expect(trill.part).toHaveBeenCalledOnce()
		expect(trill.part.mock.calls[0]?.[0]).toBe('ending')
	})

	it('sounds nothing with no part playing', () => {
		const trill = { part: vi.fn() }

		sound_part(ticking_run(0), trill)

		expect(trill.part).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9087: the sounds a frame may start are rendered ahead, before it is written.
describe('run_board_theme_notice_sound.warm_events', () => {
	it('renders every event due from the tick on, by its text’s length, and none begun before', () => {
		const run = showing({
			notice: [{ start: NOTICE_TICK, text: `${ESC}[1m${'a'.repeat(4)}${ESC}[0m` }],
			progress: [],
			row: [{ start: 1, text: 'ab' }],
		})
		const trill = { warm_event: vi.fn(), warm_part: vi.fn() }

		warm_events(run, trill, at_tick(NOTICE_TICK - 1))

		expect(trill.warm_event.mock.calls).toStrictEqual([['notice', 4, 'aaaa']])
	})

	it('renders both parts once the theme is built, none before', () => {
		const run = ticking_run(0)
		const trill = { warm_part: vi.fn() }

		warm_events(run, trill, 0)

		expect(trill.warm_part).not.toHaveBeenCalled()

		run_board_theme_layer.theme_layer(run, VIEW).draw(base_canvas(), 0)
		warm_events(run, trill, 0)

		expect(trill.warm_part.mock.calls.map(([name]) => name)).toStrictEqual(['opening', 'ending'])
	})
})
