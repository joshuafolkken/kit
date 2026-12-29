import { run_board_cells, type Cells } from '#scripts/run/board/run-board-cells'
import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { run_board_hit_mark } from '#scripts/run/board/run-board-hit-mark'
import { run_board_row_key } from '#scripts/run/board/run-board-row-key'
import { run_board_spin } from '#scripts/run/board/run-board-spin'
import { run_board_spot } from '#scripts/run/board/run-board-spot'
import { describe, expect, it } from 'vitest'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'

const { ESC } = run_board_control_characters

// joshuafolkken/kit#9191: on a clickable board the header's left column is a marked link, in the
// columns drawn whole before the NOTICE row's key. The theme layer's other tests feed it rows with no
// marks; this one takes a marked row the whole way — spun, observed, drawn — so what the theme types
// is read off the screen.

const { SIZE, VIEW, base_canvas, ticking_run } = run_board_theme_layer_fixture
const { TICK_MS } = run_board_theme_host_state
const RELEASES = 'https://github.com/joshuafolkken/kit/releases'
const WORDS = 'all calm'
const ORIGIN_MS = 10_000
const NOTICE_Y = 1
const TYPING_TICK = 2
const TYPED_TICK = 8

// The fixture's NOTICE row as a clickable board writes it: its version a marked link, its clock's colon
// a placeholder, its words keyed.
function marked_row(): string {
	const version = `${ESC}]8;;${RELEASES}${ESC}\\v1.0${ESC}]8;;${ESC}\\`
	const left = `  ${run_board_hit_mark.marked(RELEASES, version)}         `
	const clock = `11-24 19${run_board_spot.COLON}10   🔊 `

	return `${left}${clock}${run_board_row_key.keyed('notice', WORDS, WORDS)}`
}

// The NOTICE row's text from `column` on, sliced by cell: a wide character before `column` is one cell
// with its continuation but two string units, so the row's string cannot be sliced by column.
function text_from(cells: Cells, column: number): string {
	const row_start = NOTICE_Y * cells.columns
	const chars = cells.chars.subarray(row_start + column, row_start + cells.columns)

	return [...chars]
		.filter((char) => char !== run_board_cells.CONTINUATION)
		.map((char) => run_board_cells.char_text(char))
		.join('')
		.trimEnd()
}

// The NOTICE row's cells past the columns drawn whole, at each of `ticks` after the row started typing.
function typed_at(ticks: ReadonlyArray<number>): Array<string> {
	const { keyed } = run_board_spin.spun(['', marked_row()], '|', { size: SIZE })
	const run = ticking_run(ORIGIN_MS)
	const typing = keyed.map((line) => ({ ...line, start_ms: ORIGIN_MS }))
	const prefix_columns = keyed[0]?.prefix_columns ?? 0

	run_board_theme_held.observe(run, typing, ORIGIN_MS)

	return ticks.map((tick) => {
		const cells: Cells = base_canvas()

		run_board_theme_layer
			.theme_layer(run, { ...VIEW, keyed })
			.draw(cells, ORIGIN_MS + tick * TICK_MS)

		return text_from(cells, prefix_columns)
	})
}

describe('run_board_theme_layer.theme_layer over a row a click’s marks lead', () => {
	it('types the row’s words alone, no URL and no mark among them', () => {
		expect(typed_at([TYPING_TICK, TYPED_TICK])).toStrictEqual(['all█', WORDS])
	})

	it('keeps the link’s span for the click', () => {
		const { hits } = run_board_spin.spun(['', marked_row()], '|', { size: SIZE })

		expect(hits.hits).toStrictEqual([{ row: 2, action: RELEASES, from: 2, to: 6 }])
	})
})
