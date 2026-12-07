import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Grid, ThemePart } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_wopr_data } from './run-board-theme-wopr-data'
import { run_board_theme_wopr_idle } from './run-board-theme-wopr-idle'
import type { Wopr } from './run-board-theme-wopr-place'
import { run_board_theme_wopr_reveal } from './run-board-theme-wopr-reveal'

// The WARGAMES theme's opening and ending (joshuafolkken/kit#8917), ported from the confirmed theme
// demo: kit's former opening (the removed run-board-intro.ts, run-board-reveal-blocks.ts), and the
// film's last exchange.

const { put, repeated, rows_to, set_cell } = run_board_theme_host_grid
const { hash } = run_board_theme_host_hash
const { TICK_MS, letters_at, ms_of, step_after, step_of, typing_ticks } = run_board_theme_host_state
const { INTRO, LAST_WORDS, SHADES, TELETYPE_LETTER_MS } = run_board_theme_wopr_data
const { out_ink, paint_lamps, sweep_at } = run_board_theme_wopr_idle
const { next_block_ms, row_ends, written_to } = run_board_theme_wopr_reveal

// `SHALL WE PLAY A GAME?` types at the teletype's pace and holds forty ticks; then the first frame is
// written a line every one and a half ticks, two ticks of slack after the last.
const HOLD_TICKS = 40
const INTRO_TICKS = typing_ticks(INTRO.length, TELETYPE_LETTER_MS)
const REVEAL_FROM = INTRO_TICKS + HOLD_TICKS
const LINE_MS = 75
const SLACK_TICKS = 2
// The ending: the lamps go out over its first twenty ticks (each group by four before the end), the
// board's rows leave over the next twenty, six of dark screen, then WOPR's last line types, holds
// thirty ticks with the block blinking five in ten, and the screen is empty for twenty — a second, as
// every theme's ending holds its empty screen (joshuafolkken/kit#9137).
const LAMPS_OUT = 20
const LAMP_GROUP = 4
const LAMP_SALT = 81
const ROWS_FROM = LAMPS_OUT
const ROWS_TICKS = 20
const DARK_TICKS = 6
const WORDS_FROM = ROWS_FROM + ROWS_TICKS + DARK_TICKS
const WORDS_TICKS = typing_ticks(LAST_WORDS.length, TELETYPE_LETTER_MS)
const WORDS_HOLD = 30
const EMPTY_TICKS = 20
const CURSOR_BLINK = 5
const PAIR = 2
// The ticks the parts' one-shot sounds fall on (joshuafolkken/kit#9137): the opening's board starting
// to be written; the ending's screen going dark, its last line starting, its screen emptying.
const BEATS = {
	reveal: REVEAL_FROM,
	dark: ROWS_FROM + ROWS_TICKS,
	words: WORDS_FROM,
	empty: WORDS_FROM + WORDS_TICKS + WORDS_HOLD,
}

// The opening's line typed `time` ticks in.
function intro(wopr: Wopr, grid: Grid, time: number): void {
	const letters = Math.min(INTRO.length, letters_at(time, TELETYPE_LETTER_MS))
	const cursor = letters < INTRO.length ? '█' : ''

	for (let y = 0; y < wopr.api.layout.h; y++) wopr.api.blank_row(grid, y)
	put(grid, { y: 0, x: 0 }, `${INTRO.slice(0, letters)}${cursor}`, 'body')
}

// The whole ms into the reveal `time` ticks into the opening is, on its own line's and block's moment.
function reveal_ms(time: number): number {
	return ms_of(time) - REVEAL_FROM * TICK_MS
}

// The board written so far `time` ticks into the opening, each row's block count kept in `blocks` for
// `next_block_ms`; no spinner, sweep or blink runs until the frame is out: the lamps are drawn out.
function reveal(wopr: Wopr, grid: Grid, time: number, blocks: Array<number>): void {
	const { h, w } = wopr.api.layout
	const { sweep } = wopr
	const ms = reveal_ms(time)

	paint_lamps(wopr, grid, out_ink)
	put(grid, { y: sweep.y, x: sweep.left }, repeated(' ', sweep.cells), 'body')

	for (let y = 0; y < h; y++) {
		const ends = row_ends(grid, y)
		const to = written_to(ends, y, ms, { w, line_ms: LINE_MS })

		blocks[y] = ends.length
		put(grid, { y, x: to }, ' '.repeat(Math.max(0, w - to)), 'body')
	}
}

function opening_of(wopr: Wopr): ThemePart {
	const { h } = wopr.api.layout
	// The blocks of each row the reveal last drew, which its next block's moment reads.
	const blocks: Array<number> = []

	return {
		ticks: REVEAL_FROM + Math.ceil((h * LINE_MS) / TICK_MS) + SLACK_TICKS,
		note: 'SHALL WE PLAY A GAME? types (50 ms a letter) and holds 2 s; the board is written in a line every 75 ms, block by block',
		draw: (grid, tick, state) => {
			if (tick < REVEAL_FROM) intro(wopr, grid, tick + state.time - state.tick)
			else reveal(wopr, grid, state.time, blocks)
		},
		// Each letter and each block is written on its own moment, not on the tick after it.
		next_change: (state) => {
			if (state.tick < INTRO_TICKS) return step_after(state.time, TELETYPE_LETTER_MS)
			if (state.tick < REVEAL_FROM) return Infinity

			return (
				REVEAL_FROM +
				next_block_ms(reveal_ms(state.time), blocks, { h, line_ms: LINE_MS }) / TICK_MS
			)
		},
	}
}

function lamp_out(
	wopr: Wopr,
	grid: Grid,
	lamp: { row: number; index: number },
	tick: number,
): void {
	const { x, top } = wopr.lamps
	const { row, index } = lamp
	const out_at = Math.floor(
		hash(row, Math.floor(index / LAMP_GROUP), LAMP_SALT) * (LAMPS_OUT - LAMP_GROUP),
	)

	if (tick >= out_at) set_cell(grid, { y: top + row, x: x + PAIR * index }, ['■', out_ink(row)])
}

// The lamps go out group by group and the sweep stops.
function lamps_out(wopr: Wopr, grid: Grid, tick: number): void {
	const area = rows_to(grid, wopr.bottom)

	for (const row of SHADES.keys()) {
		for (let index = 0; index < wopr.lamps.count; index++) {
			lamp_out(wopr, area, { row, index }, tick)
		}
	}

	// The sweep stops at its first cell while the lamps go out.
	sweep_at(wopr, grid, tick < LAMPS_OUT ? 0 : undefined)
}

// The rows leaving count their time from the tick before ROWS_FROM: none gone there, all a second on.
const ROWS_ZERO = ROWS_FROM - 1

// A row leaving's period in ms: a second shared between the rows with text.
function row_ms(wopr: Wopr): number {
	return (ROWS_TICKS * TICK_MS) / (wopr.last_row + 1)
}

// The board's rows leave from the bottom up, all of them over a second, one at a time, each on its own
// moment — on each tick as many as before; the rows past the last with text are gone from the start.
function rows_leave(wopr: Wopr, grid: Grid, time: number): void {
	const { last_row } = wopr
	const gone = time > ROWS_ZERO ? step_of(time - ROWS_ZERO, row_ms(wopr)) : 0
	const from = Math.max(0, last_row + 1 - gone)

	for (let y = from; y < wopr.api.layout.h; y++) wopr.api.blank_row(grid, y)
}

// When the next row leaves, as `ThemePart.next_change`: Infinity outside their second.
function rows_next(wopr: Wopr, time: number): number {
	const since = time - ROWS_ZERO

	if (since < 0 || since >= ROWS_TICKS) return Infinity

	return ROWS_ZERO + step_after(since, row_ms(wopr))
}

// WOPR's last line at the top left, where the opening typed, its block blinking while it holds.
// `time` ticks into the ending, the line typed at the teletype's pace; its hold counted in ticks.
function last_words(wopr: Wopr, grid: Grid, time: number): void {
	const typed = letters_at(time - WORDS_FROM, TELETYPE_LETTER_MS)
	const held = Math.floor(time) - WORDS_FROM + 1 - WORDS_TICKS

	for (let y = 0; y < wopr.api.layout.h; y++) wopr.api.blank_row(grid, y)
	if (held > WORDS_HOLD) return
	const has_cursor = held <= 0 || Math.floor(held / CURSOR_BLINK) % PAIR === 0

	put(grid, { y: 0, x: 0 }, `${LAST_WORDS.slice(0, typed)}${has_cursor ? '█' : ''}`, 'body')
}

// The last line's letters as the ending's sound hears them: the trill while they type, the typed end
// once through, as the opening's line (joshuafolkken/kit#8917).
const WORDS_TYPED = {
	from_ms: WORDS_FROM * TICK_MS,
	to_ms: WORDS_FROM * TICK_MS + LAST_WORDS.length * TELETYPE_LETTER_MS,
}

// When the last line's next letter lands, as `ThemePart.next_change`: Infinity but while it types.
function words_next(time: number): number {
	const since = time - WORDS_FROM

	if (since < 0 || since >= WORDS_TICKS) return Infinity

	return WORDS_FROM + step_after(since, TELETYPE_LETTER_MS)
}

function ending_of(wopr: Wopr): ThemePart {
	return {
		ticks: WORDS_FROM + WORDS_TICKS + WORDS_HOLD + EMPTY_TICKS,
		typing: { spans: [WORDS_TYPED], typed_ms: WORDS_TYPED.to_ms },
		note: 'the lamps go out, the board leaves from the bottom up, and WOPR types HOW ABOUT A NICE GAME OF CHESS?',
		draw: (grid, tick, state) => {
			if (tick >= WORDS_FROM) {
				last_words(wopr, grid, tick + state.time - state.tick)

				return
			}

			lamps_out(wopr, grid, tick)
			rows_leave(wopr, grid, state.time)
		},
		next_change: (state) => Math.min(rows_next(wopr, state.time), words_next(state.time)),
	}
}

const run_board_theme_wopr_parts = { BEATS, ending_of, opening_of }

export { run_board_theme_wopr_parts }
