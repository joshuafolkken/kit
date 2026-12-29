import { stripVTControlCharacters as node_strip, styleText as node_style } from 'node:util'
import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { describe, expect, it } from 'vitest'
import { stripVTControlCharacters, styleText } from './run-board-web-style-text'

const { BEL, ESC } = run_board_control_characters

// joshuafolkken/kit#9182: the browser's `styleText` and `stripVTControlCharacters` write what Node's
// write, always in colour.

const TEXT = 'lane 3/4'

// Node's own `styleText`, made to colour as the browser's always does.
function node_styled(format: Parameters<typeof node_style>[0], text: string): string {
	return node_style(format, text, { validateStream: false })
}

describe('run_board_web_style_text.styleText', () => {
	it.each([
		['bold'],
		['dim'],
		['red'],
		['bgBlueBright'],
		['strikethrough'],
		['#3a7'],
		['#33aa77'],
	] as const)('writes the SGR codes Node writes for %s', (format) => {
		expect(styleText(format, TEXT)).toBe(node_styled(format, TEXT))
	})

	it('writes the codes of several formats in order, as Node does', () => {
		expect(styleText(['bold', 'red'], TEXT)).toBe(node_styled(['bold', 'red'], TEXT))
	})

	it('opens a style again after a close found inside the text', () => {
		const inner = node_styled('red', 'x')
		const dimmed = node_styled('bold', 'y')

		expect(styleText('green', `a${inner}b`)).toBe(node_styled('green', `a${inner}b`))
		expect(styleText('dim', `a${dimmed}b`)).toBe(node_styled('dim', `a${dimmed}b`))
	})

	it('leaves the text as it is for `none`', () => {
		expect(styleText('none', TEXT)).toBe(TEXT)
	})
})

describe('run_board_web_style_text.stripVTControlCharacters', () => {
	it('takes out what Node takes out', () => {
		const painted = `${node_styled(['bold', '#ff8800'], TEXT)}${ESC}]8;;https://x.test${BEL}link${ESC}]8;;${BEL}`

		expect(stripVTControlCharacters(painted)).toBe(node_strip(painted))
		expect(stripVTControlCharacters(painted)).toBe(`${TEXT}link`)
	})
})
