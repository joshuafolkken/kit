import { describe, expect, it } from 'vitest'
import { run_board_note_filed, type BoardNote } from './run-board-note-filed'

// The issues a run filed in this repository, read off the board's notes: a filed note's own number,
// none for a park or a note, and none for an Issue filed elsewhere, which keeps its qualified name.

function note_of(kind: BoardNote['kind'], issue: string | undefined): BoardNote {
	return { kind, at_ms: 0, issue, text: 'x' }
}

describe('run_board_note_filed.filed_numbers', () => {
	it('names the filed notes by number', () => {
		const notes = [note_of('filed', '3438'), note_of('park', '13'), note_of('note', '7')]

		expect(run_board_note_filed.filed_numbers(notes)).toStrictEqual(new Set([3438]))
	})

	it('leaves out a filing elsewhere and one with no issue', () => {
		const notes = [note_of('filed', 'other/repo#5'), note_of('filed', undefined)]

		expect(run_board_note_filed.filed_numbers(notes)).toStrictEqual(new Set())
	})
})
