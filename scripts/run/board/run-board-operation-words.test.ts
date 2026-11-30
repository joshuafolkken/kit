import { describe, expect, it } from 'vitest'
import { run_board_operation_words } from './run-board-operation-words'

// The newest thing a session did, as the board writes it: the tool and what it was pointed at.

describe('run_board_operation_words.words_of', () => {
	it('writes the tool and its target', () => {
		const operation = { kind: 'Bash', target: 'pnpm josh test:related', at_ms: 0 }

		expect(run_board_operation_words.words_of(operation)).toBe('Bash pnpm josh test:related')
	})

	it('writes the tool alone where it was pointed at nothing', () => {
		expect(run_board_operation_words.words_of({ kind: 'Read', target: undefined, at_ms: 0 })).toBe(
			'Read',
		)
	})
})
