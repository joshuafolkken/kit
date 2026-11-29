import { describe, expect, it } from 'vitest'
import { run_board_fit } from './run-board-fit'
import { run_board_hit_mark } from './run-board-hit-mark'

// joshuafolkken/kit#9191: the marks a click reads come out of the frame before it is written, and
// take no columns while it is laid out.

const { marked, unmarked } = run_board_hit_mark

describe('run_board_hit_mark', () => {
	it('takes every mark out of a line, nested ones included', () => {
		const head = `▾ lanes ${marked('https://x.test/1', '1')}`
		const line = `a ${marked('l', head)} b`

		expect(unmarked(line)).toBe('a ▾ lanes 1 b')
	})

	it('takes the open mark out of a line cut inside its span', () => {
		expect(unmarked(`a ${marked('l', 'lanes').slice(0, -1)}`)).toBe('a lanes')
	})

	it('leaves a line with no mark as it is', () => {
		expect(unmarked('plain')).toBe('plain')
	})

	it('counts the marks as no columns', () => {
		expect(run_board_fit.width_of(marked('l', 'lanes'))).toBe('lanes'.length)
	})
})
