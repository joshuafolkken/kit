import { describe, expect, it } from 'vitest'
import { run_board_paint } from './run-board-paint'
import { Buffer, WriteStream } from './run-board-web-node'

// joshuafolkken/kit#9182: what stands for `node:tty` and `buffer` in the browser bundle.

describe('run_board_web_node', () => {
	it('draws 24-bit colour, as a browser’s terminal does', () => {
		expect(new WriteStream().getColorDepth()).toBe(run_board_paint.RGB_COLOR_DEPTH)
	})

	it('takes nothing in a browser for a Node buffer', () => {
		expect(Buffer.isBuffer()).toBe(false)
	})
})
