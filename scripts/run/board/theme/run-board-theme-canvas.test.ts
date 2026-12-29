import { run_board_cells } from '#scripts/run/board/run-board-cells'
import { run_board_cells_ansi } from '#scripts/run/board/run-board-cells-ansi'
import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { describe, expect, it } from 'vitest'
import { run_board_theme_host_final_fixture } from './host/run-board-theme-host-final-fixture'
import type { FinalCell, FinalGrid } from './host/run-board-theme-host-types'
import { run_board_theme_canvas } from './run-board-theme-canvas'

const { CSI, ESC } = run_board_control_characters

const PAINT = `${CSI}38;2;1;2;3m`
const LINK = 'https://example.com'

// `frame` put over `canvas` in the style ids the host's converter gives its finished cells.
function put_frame(canvas: ReturnType<typeof run_board_cells.cells_of>, frame: FinalGrid): void {
	const { styles } = run_board_theme_host_final_fixture.cells_of_frame(frame, canvas)

	run_board_theme_canvas.put_frame(canvas, frame, styles)
}

function cell(ch: string): FinalCell {
	return [ch, PAINT, '']
}

function canvas_of(text: string, columns = 4): ReturnType<typeof run_board_cells.cells_of> {
	const cells = run_board_cells.cells_of({ rows: 1, columns })

	run_board_cells_ansi.paint(cells, text)

	return cells
}

function chars_of(cells: ReturnType<typeof canvas_of>): Array<string> {
	return [...cells.chars].map((char) => run_board_cells.char_text(char))
}

describe('run_board_theme_canvas.put_frame', () => {
	it('puts each frame cell in its painted style, nothing past the canvas', () => {
		const cells = canvas_of('abcd', 2)

		put_frame(cells, [[cell('x'), cell('y'), cell('z')], [cell('w')]])

		expect(chars_of(cells)).toEqual(['x', 'y'])
		expect(run_board_cells.style_of(cells.styles[0] ?? 0).sgr).toBe(PAINT)
	})

	it('keeps a link where the theme left the character', () => {
		const cells = canvas_of(`${ESC}]8;;${LINK}${ESC}\\ab${ESC}]8;;${ESC}\\`)

		put_frame(cells, [[cell('a'), cell('x')]])

		expect(run_board_cells.style_of(cells.styles[0] ?? 0).link).toBe(LINK)
		expect(run_board_cells.style_of(cells.styles[1] ?? 0).link).toBe('')
	})
})

describe('run_board_theme_canvas.put_frame — a linked blank', () => {
	it('keeps a linked blank while the words on both sides keep their link', () => {
		const cells = canvas_of(`${ESC}]8;;${LINK}${ESC}\\a b${ESC}]8;;${ESC}\\`)

		put_frame(cells, [[cell('a'), cell(' '), cell('b')]])

		expect(run_board_cells.style_of(cells.styles[1] ?? 0).link).toBe(LINK)
	})

	it('drops a linked blank’s link once the theme blanked its words', () => {
		const cells = canvas_of(`${ESC}]8;;${LINK}${ESC}\\a b${ESC}]8;;${ESC}\\`)

		put_frame(cells, [[cell(' '), cell(' '), cell(' ')]])

		expect(run_board_cells.style_of(cells.styles[1] ?? 0).link).toBe('')
	})
})

describe('run_board_theme_canvas.put_frame — a wide character', () => {
	it('keeps a wide character whole, and blanks one the theme split', () => {
		const kept = canvas_of('🔊x')
		const split = canvas_of('🔊x')

		put_frame(kept, [[cell('🔊'), cell(''), cell('x')]])
		put_frame(split, [[cell('🔊'), cell('-'), cell('x')]])

		expect(kept.chars[1]).toBe(run_board_cells.CONTINUATION)
		expect(chars_of(split).slice(0, 2)).toEqual([' ', '-'])
	})

	it('blanks a wide character second half the theme left alone after taking its first', () => {
		const cells = canvas_of('🔊x')

		put_frame(cells, [[cell('-'), cell(''), cell('x')]])

		expect(chars_of(cells).slice(0, 2)).toEqual(['-', ' '])
	})
})
