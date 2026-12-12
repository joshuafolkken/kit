import { run_board_paint } from '#scripts/run/board/run-board-paint'
import { describe, expect, it, vi } from 'vitest'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import { run_board_theme_demo_sound } from './run-board-theme-demo-sound'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import { run_board_theme_registry } from './run-board-theme-registry'
import type { ThemeRun } from './run-board-theme-run'

// joshuafolkken/kit#8917: demo mode's sound follows the demo's timeline — the trill on while its text
// types — and the board's real events, which the screen does not show, sound nothing; the board's cue
// is silent in demo mode and while a theme is shown, whose score sounds instead.

const { SILENT, demo_typing, heard, muted } = run_board_theme_demo_sound
const { VIEW, base_canvas, ticking_run } = run_board_theme_layer_fixture
const { TICK_MS } = run_board_theme_host_state
const ROW_TEXT = 'abcdefghij'
const BOARD = { is_on: true, left_ms: 300 }
const TYPED_TICKS = 4
// The sound of the demo's text typing four ticks in: the letters still to come, at its pace of a letter
// a tick.
const TYPING = {
	is_on: true,
	left_ms: (ROW_TEXT.length - TYPED_TICKS - 1) * TICK_MS,
	letter_ms: TICK_MS,
}

// A run built over the fixture's base, in demo mode with a ROW typing from tick 0.
function demo_run(): ThemeRun {
	const run = ticking_run(0)

	run_board_theme_layer.theme_layer(run, VIEW).draw(base_canvas(), 0)
	run.demo = {
		timeline: { notice: [], progress: [], row: [{ start: 0, text: ROW_TEXT }] },
		entered: 'wopr',
	}

	return run
}

describe('run_board_theme_demo_sound.demo_typing', () => {
	it('types while the demo’s ROW types, for the letters still to come', () => {
		expect(demo_typing(demo_run(), TYPED_TICKS * TICK_MS)).toStrictEqual(TYPING)
	})

	it('is silent once the demo’s text has typed through', () => {
		expect(demo_typing(demo_run(), ROW_TEXT.length * 2 * TICK_MS)).toStrictEqual(SILENT)
	})

	it('is silent out of demo mode, while a part plays, or before the theme is built', () => {
		const run = demo_run()
		const fresh = ticking_run(0)
		const out = demo_run()

		out.demo = undefined
		fresh.demo = run.demo
		run.part = { name: 'opening', start_ms: 0 }

		expect([run, fresh, out].map((each) => demo_typing(each, 0))).toStrictEqual([
			SILENT,
			SILENT,
			SILENT,
		])
	})
})

// The PROGRESS trill of each theme value, as the registry hands a live run it from the theme rows.
const REGISTRY_RUN = run_board_theme_registry.run_of(undefined, run_board_paint.RGB_COLOR_DEPTH)

// A demo run whose PROGRESS, not its ROW, types from tick 0, in the theme `value`.
function progress_run(value: ThemeRun['value']): ThemeRun {
	if (REGISTRY_RUN === undefined) throw new Error('no registry run in 24-bit color')
	const run = demo_run()

	run.value = value
	run.is_progress_trilled = REGISTRY_RUN.is_progress_trilled
	run.demo = {
		timeline: { notice: [], progress: [{ start: 0, text: ROW_TEXT }], row: [] },
		entered: 'wopr',
	}

	return run
}

describe('run_board_theme_demo_sound PROGRESS trill', () => {
	it('trills while a PROGRESS types in a theme whose score does not sound it whole', () => {
		expect(demo_typing(progress_run('wopr'), TYPED_TICKS * TICK_MS)).toStrictEqual(TYPING)
		expect(demo_typing(progress_run(''), TYPED_TICKS * TICK_MS)).toStrictEqual(TYPING)
	})

	it('keeps the trill off a PROGRESS in rk800, whose cues are its whole sound', () => {
		expect(demo_typing(progress_run('rk800'), TYPED_TICKS * TICK_MS)).toStrictEqual(SILENT)
	})

	it('still trills rk800’s ROW', () => {
		const run = demo_run()

		run.value = 'rk800'

		expect(demo_typing(run, TYPED_TICKS * TICK_MS)).toStrictEqual(TYPING)
	})
})

// A run built over the fixture's base, out of demo mode, the board's row `key` typing from tick 0.
function live_run(key: string): ThemeRun {
	const run = demo_run()
	const line = { key, index: 14, row: 15, text: ROW_TEXT, prefix_columns: 0, start_ms: 0 }

	run.demo = undefined
	run_board_theme_held.observe(run, [line], 0)

	return run
}

describe('run_board_theme_demo_sound.heard', () => {
	it('hears the demo’s typing in demo mode, not the board’s', () => {
		expect(heard(demo_run(), ROW_TEXT.length * 2 * TICK_MS, BOARD)).toStrictEqual(SILENT)
	})

	it('hears a lane row’s ROW out of demo mode while the theme types it', () => {
		const run = live_run('lanes:8899')

		expect(heard(run, TYPED_TICKS * TICK_MS, BOARD)).toStrictEqual(TYPING)
		expect(heard(run, ROW_TEXT.length * 2 * TICK_MS, BOARD)).toStrictEqual(SILENT)
	})

	// A done, queued, waiting or decision row starts no event: the theme draws it whole.
	it('hears nothing of a board row the theme types no letter of', () => {
		expect(heard(live_run('done:8899'), TYPED_TICKS * TICK_MS, BOARD)).toStrictEqual(SILENT)
	})

	it('hears the board’s own typing through a part out of demo mode', () => {
		const run = live_run('done:8899')

		run.part = { name: 'ending', start_ms: 0 }

		expect(heard(run, TYPED_TICKS * TICK_MS, BOARD)).toBe(BOARD)
	})
})

describe('run_board_theme_demo_sound.muted', () => {
	it('passes the cue through on a board showing no theme', () => {
		const cue = vi.fn()
		const run = ticking_run(0)

		run.value = ''
		muted(cue, run)?.('alert')

		expect(cue).toHaveBeenCalledWith('alert')
	})

	it('keeps the cue silent in demo mode and while a theme is shown', () => {
		const cue = vi.fn()

		muted(cue, demo_run())?.('alert')
		muted(cue, ticking_run(0))?.('alert')

		expect(cue).not.toHaveBeenCalled()
	})

	it('leaves the cue as it is with no run or no cue', () => {
		const cue = vi.fn()

		expect(muted(cue, undefined)).toBe(cue)
		expect(muted(undefined, ticking_run(0))).toBeUndefined()
	})
})
