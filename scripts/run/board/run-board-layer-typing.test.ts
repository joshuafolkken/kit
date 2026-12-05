import { describe, expect, it } from 'vitest'
import { run_board_cells, type Cells } from './run-board-cells'
import { run_board_layer_typing } from './run-board-layer-typing'
import { run_board_type_rows, type TypingLine } from './run-board-type-rows'

// The typing layer of a board in no theme: a row new to the board types in — its cells past the typed
// columns blank, a cursor right after the last letter — while a row typing over its saved line and an
// empty seat's reworded line are drawn whole.

const { BLANK, char_id, char_text } = run_board_cells
const { columns_at, next_letter_ms } = run_board_type_rows
const { typing_layer } = run_board_layer_typing
const SIZE = { rows: 3, columns: 20 }
const FILLED = char_id('x')
const START_MS = 1000
const TEXT = '  abcdefghij'
const PREFIX = 2
const LETTERS_IN_MS = 120

function line_of(over: Partial<TypingLine> = {}): TypingLine {
	return {
		key: 'lanes:1',
		index: 0,
		row: 2,
		text: TEXT,
		prefix_columns: PREFIX,
		start_ms: START_MS,
		...over,
	}
}

const LINE = line_of()

// The canvas drawn full of `x`, then the layer of `lines` over it at `at_ms`.
function drawn(lines: ReadonlyArray<TypingLine>, at_ms: number, size = SIZE): Cells {
	const canvas = run_board_cells.cells_of(size, FILLED)

	typing_layer({ seen: undefined, lines }).draw(canvas, at_ms)

	return canvas
}

function row_text(canvas: Cells, row: number): string {
	const from = (row - 1) * canvas.columns
	const ids = canvas.chars.slice(from, from + canvas.columns)

	return Array.from(ids, (id) => (id === BLANK ? ' ' : char_text(id))).join('')
}

describe('run_board_layer_typing.typing_layer — a row new to the board', () => {
	it('blanks the columns not yet typed, the cursor after the last letter typed, the rest whole', () => {
		const at_ms = START_MS + LETTERS_IN_MS
		const typed = columns_at(LINE, at_ms)
		const canvas = drawn([LINE], at_ms)
		const row = row_text(canvas, 2)
		const untyped = TEXT.length - typed - 1

		expect(typed).toBeGreaterThan(PREFIX)
		expect(row.slice(0, typed)).toBe('x'.repeat(typed))
		expect(row.slice(typed, TEXT.length)).toBe(`█${' '.repeat(untyped)}`)
		expect(row.slice(TEXT.length)).toBe('x'.repeat(SIZE.columns - TEXT.length))
		expect(row_text(canvas, 1)).toBe('x'.repeat(SIZE.columns))
	})

	it('draws the line whole, no cursor, once it is typed through', () => {
		const late = START_MS + 10_000

		expect(row_text(drawn([LINE], late), 2)).toBe('x'.repeat(SIZE.columns))
	})

	it('keeps the cursor within the pane where the line is wider than it', () => {
		const narrow = { rows: 3, columns: 4 }
		const row = row_text(drawn([LINE], START_MS, narrow), 2)

		expect(row).toHaveLength(narrow.columns)
		expect(row.slice(0, PREFIX)).toBe('xx')
	})

	it('draws nothing for a row below the pane', () => {
		const below = line_of({ row: SIZE.rows + 1 })

		expect(drawn([below], START_MS).chars.every((id) => id === FILLED)).toBe(true)
	})
})

describe('run_board_layer_typing.typing_layer — lines drawn whole', () => {
	it.each([
		['a row typing over its saved line', line_of({ under: 'saved' })],
		['an empty seat whose words changed', line_of({ key: 'seat:1' })],
	])('draws %s whole', (_name, line) => {
		expect(row_text(drawn([line], START_MS), 2)).toBe('x'.repeat(SIZE.columns))
	})
})

describe('run_board_layer_typing.typing_layer — its next change', () => {
	it('wakes at the next letter of any row, never once every row is typed', () => {
		const layer = typing_layer({ seen: undefined, lines: [LINE] })
		const whole = typing_layer({ seen: undefined, lines: [line_of({ under: 'saved' })] })

		expect(layer.next_change_ms(START_MS)).toBe(next_letter_ms(LINE, START_MS))
		expect(layer.next_change_ms(START_MS + 10_000)).toBe(Infinity)
		expect(whole.next_change_ms(START_MS)).toBe(Infinity)
		expect(layer.is_decor).toBe(false)
	})
})
