import { describe, expect, it } from 'vitest'
import { run_board_theme } from './run-board-theme'
import { process } from './run-board-web-process'

// joshuafolkken/kit#9182: the `process` a browser's board reads — a terminal, and an empty environment,
// so nothing of the server's environment reaches a browser.

describe('run_board_web_process', () => {
	it('reads as a terminal with an empty environment', () => {
		expect(process).toStrictEqual({ env: {}, stdout: { isTTY: true } })
	})

	it('names no theme, so the board takes the one the page gives it', () => {
		expect(run_board_theme.choose([], process.env)).toMatchObject({ theme: undefined })
	})
})
