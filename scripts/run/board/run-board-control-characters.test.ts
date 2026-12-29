import { describe, expect, it } from 'vitest'
import { run_board_control_characters } from './run-board-control-characters'

const { ESC, BEL, NUL, CSI } = run_board_control_characters

function code_points(text: string): Array<number | undefined> {
	return [...text].map((character) => character.codePointAt(0))
}

describe('run_board_control_characters', () => {
	it.each([
		['ESC', ESC, [27]],
		['BEL', BEL, [7]],
		['NUL', NUL, [0]],
		['CSI', CSI, [27, 91]],
	])('spells %s with its own code points', (_name, text, expected) => {
		expect(code_points(text)).toStrictEqual(expected)
	})
})
