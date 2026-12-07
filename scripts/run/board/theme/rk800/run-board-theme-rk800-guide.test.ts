import { run_board_theme_draw } from '#scripts/run/board/theme/run-board-theme-draw'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_fixture } from './run-board-theme-rk800-fixture'
import { run_board_theme_rk800_guide } from './run-board-theme-rk800-guide'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's parts over a ROW's reconstruction view: a clue's pin, up as the head arrives on
// its stop, its caption once the confirmed pin has stayed, the drifting dots, and the panel's
// tutorial lines.

const { HINTS, HINT_W, PIN, caption_tick, dots, hint, overlay, pinned } =
	run_board_theme_rk800_guide
const { scrub_of } = run_board_theme_rk800_scrub
const { HOST, draw_at, row_text } = run_board_theme_rk800_fixture
// The demo's ROW of 131 letters from tick 10: its head travelling, waiting on the first clue's stop,
// the tick of the ROW that clue is confirmed on (its 108th letter), and the head back on the
// second's stop.
const START = 10
const LETTERS = 131
const TRAVELLING = START + 30
const WAITING = START + 90
const CONFIRMED_AT = 107
const BACK = START + 120
const PANE_TOP = HOST.layout.area_top + 1
const [, PIN_MIDDLE = ''] = PIN.rows
// The pin's top edge with its small triangle in the gap.
const TOPPED = '┏━ ▼ ━┓'
const DOT_PACE = 6
// The first clue's caption, and the second's two lines.
const LANE_CAPTION = '▣ #8826 NEW LANE ●'
const JOINED = { lead: 'A NEW LANE', under: 'JOINED THE RUN' }

function emptied(tick: number): Scrub {
	const scrub = scrub_of(draw_at('r', tick))

	run_board_theme_draw.clear_pane(scrub.pane)

	return scrub
}

function pane_text(scrub: Scrub): string {
	const { w, h } = scrub.pane.box
	const rows = Array.from({ length: h }, (_, y) => row_text(scrub.pane.grid, PANE_TOP + y))

	return rows.map((row) => row.slice(0, w)).join('\n')
}

// The view's own parts alone on the demo's ROW at `tick`.
function overlaid(tick: number): string {
	const scrub = emptied(tick)

	overlay(scrub)

	return pane_text(scrub)
}

function dotted(tick: number): string {
	const scrub = emptied(WAITING)

	dots(scrub, tick)

	return pane_text(scrub)
}

describe('run_board_theme_rk800_guide.pinned', () => {
	it('stands a clue’s pin once the head stands on its stop, never while it travels', () => {
		const ticks = [TRAVELLING, WAITING, BACK]

		expect(ticks.map((tick) => pinned(scrub_of(draw_at('r', tick))))).toStrictEqual([[], [0], [1]])
	})

	it('keeps a confirmed clue’s pin until its caption takes its place', () => {
		const scrub = scrub_of(draw_at('r', START + CONFIRMED_AT))

		expect(pinned(scrub)).toStrictEqual([0])
	})
})

describe('run_board_theme_rk800_guide.caption_tick', () => {
	it('first draws the first clue’s caption half a second after it is confirmed', () => {
		expect(caption_tick(LETTERS)).toBe(CONFIRMED_AT + 10)
	})
})

describe('run_board_theme_rk800_guide.overlay', () => {
	it('shows no part of its own while the head travels', () => {
		expect(overlaid(TRAVELLING).trim()).toBe('')
	})

	it('stands the pin, its white triangle in its top edge, and no caption while a clue is open', () => {
		const text = overlaid(WAITING)

		expect(text).toContain(TOPPED)
		expect(text).toContain(PIN_MIDDLE)
		expect(text).not.toContain('▣')
	})

	it('captions the confirmed clue with the lane’s number and its time, a rule beside it', () => {
		const text = overlaid(BACK)

		expect(text).toContain(LANE_CAPTION)
		expect(text).toContain('04:423')
		expect(text).toContain('───')
		expect(text).toContain(TOPPED)
	})

	it('keeps the second clue’s caption back until the completion', () => {
		const text = overlaid(START + LETTERS - 1)

		// The second clue's pin stands over the caption's place, so its mark is what tells.
		expect(text).toContain(LANE_CAPTION)
		expect(text.startsWith(' ▣')).toBe(false)
		expect(text).not.toContain(JOINED.under)
	})

	it('captions the second clue at the completion: its two lines beside the mark, over its time', () => {
		const [first = '', second = '', third = ''] = overlaid(START + LETTERS).split('\n', 3)

		expect(first.startsWith(` ▣ ${JOINED.lead} ● `)).toBe(true)
		expect(second.startsWith(`   ${JOINED.under} `)).toBe(true)
		expect(third).toMatch(/^ {3}\d{2}:\d{3} /u)
		expect(first).toContain(LANE_CAPTION)
	})
})

describe('run_board_theme_rk800_guide.dots', () => {
	it('drifts its few dots a cell left every sixth tick', () => {
		const [first, held, moved] = [dotted(0), dotted(DOT_PACE - 1), dotted(DOT_PACE)]

		expect(first.trim()).not.toBe('')
		expect(held).toBe(first)
		expect(moved).not.toBe(first)
	})
})

describe('run_board_theme_rk800_guide.hint', () => {
	it('lays the tutorial’s lines flush right, one under another', () => {
		const scrub = emptied(WAITING)
		const right = scrub.pane.box.w

		hint(scrub.pane, { right, y: 0 }, HINTS.rewind)

		const [first = '', second = ''] = pane_text(scrub).split('\n', 2)

		expect(first.endsWith('REWIND TO SEARCH')).toBe(true)
		expect(second.endsWith('FOR A NEW FINDING')).toBe(true)
		expect(HINT_W).toBeGreaterThanOrEqual('FOR A NEW FINDING'.length)
	})
})
