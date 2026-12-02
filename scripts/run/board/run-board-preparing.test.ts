import { describe, expect, it } from 'vitest'
import { run_board_cells } from './run-board-cells'
import { run_board_cells_ansi } from './run-board-cells-ansi'
import { run_board_frame_fixture } from './run-board-frame-fixture'
import { run_board_preparing } from './run-board-preparing'

// The preparing mark: centered, whole or not at all, drawn only while a render is due, and the state
// that lets a frame render only once the mark is on screen.

const { LOADING, WORDS, layer, mark_of, may_render, shown, text_of, written } = run_board_preparing
const { lines_of } = run_board_frame_fixture
const SIZE = { rows: 24, columns: 80 }
// The box around the longer of the two messages: two blanks and a side each way.
const BOX_WIDTH = Math.max(WORDS.length, LOADING.length) + 6

// The box `text` draws, painted onto a screen of SIZE.
function painted(text: string): Array<string> {
	const canvas = run_board_cells.cells_of(SIZE)

	run_board_cells_ansi.paint(canvas, text)

	return lines_of(canvas)
}

function drawn(is_preparing: boolean): Array<string> {
	const canvas = run_board_cells.cells_of(SIZE)

	layer(mark_of(), () => is_preparing).draw(canvas, 0)

	return lines_of(canvas)
}

describe('run_board_preparing.layer', () => {
	it('draws the mark in the middle of the screen while preparing', () => {
		const lines = drawn(true)
		const row = lines.findIndex((line) => line.includes(WORDS))

		expect(row).toBe(Math.floor((SIZE.rows - 3) / 2) + 1)
		expect(lines[row]?.indexOf('│')).toBe(Math.floor((SIZE.columns - BOX_WIDTH) / 2))
	})

	it('draws nothing otherwise', () => {
		expect(drawn(false)).toStrictEqual([])
	})
})

describe('run_board_preparing.text_of', () => {
	it('draws no part of the box where the screen has no room for all of it', () => {
		expect(text_of({ rows: 2, columns: 80 })).toBe('')
		expect(text_of({ rows: 24, columns: 10 })).toBe('')
		expect(text_of(run_board_preparing.NO_ROOM)).toBe('')
	})

	// joshuafolkken/kit#9216: the box the board shows until its first frame.
	it('draws the loading words in the box the sound mark draws, cell for cell around them', () => {
		const loading = painted(text_of(SIZE, LOADING))
		const sound = painted(text_of(SIZE))
		const row = loading.findIndex((line) => line.includes(LOADING))

		expect(row).toBe(sound.findIndex((line) => line.includes(WORDS)))
		expect(loading.map((line) => line.length)).toStrictEqual(sound.map((line) => line.length))
		expect(loading[row - 1]).toBe(sound[row - 1])
	})
})

describe('run_board_preparing mark state', () => {
	it('lets a frame render only once the mark is on screen', () => {
		const mark = mark_of()

		mark.drawn = true
		expect(may_render(mark)).toBe(false)
		written(mark)
		mark.drawn = true
		expect(may_render(mark)).toBe(true)
	})

	it('lets a frame with no mark render, and counts a mark written at the start as on screen', () => {
		const mark = mark_of()

		expect(may_render(mark)).toBe(true)
		expect(may_render(undefined)).toBe(true)
		shown(mark)
		mark.drawn = true
		expect(may_render(mark)).toBe(true)
	})
})
