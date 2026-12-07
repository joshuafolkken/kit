import { describe, expect, it } from 'vitest'
import { run_board_serve_digest } from './run-board-serve-digest'

const { digested_path } = run_board_serve_digest

describe('run_board_serve_digest.digested_path', () => {
	it('names the file by its stem, a twelve-digit hex digest and its extension', () => {
		expect(digested_path('run-board-web', 'js', 'body')).toMatch(
			/^\/run-board-web\.[\da-f]{12}\.js$/u,
		)
	})

	it('gives the same content one name, as a string or a buffer', () => {
		expect(digested_path('xterm', 'css', 'same')).toBe(
			digested_path('xterm', 'css', Buffer.from('same')),
		)
	})

	it('gives changed content a new name', () => {
		expect(digested_path('xterm', 'js', 'one')).not.toBe(digested_path('xterm', 'js', 'two'))
	})
})
