import type { FiledKind } from '#scripts/run/event/run-event-filed'

// The board's findings as the frame reads them, notes already read off the stream
// (`run-board-notes.ts` reads them), so a board drawn where it is watched (joshuafolkken/kit#9182)
// draws them without the stream reader.

type NoteKind = 'filed' | 'park' | 'note'

interface BoardNote {
	kind: NoteKind
	at_ms: number
	// The issue the line is about: the filed Issue, the parked child, or the one a note names.
	issue: string | undefined
	text: string
	// Whose work turned up a filed Issue: the lane child, else the Issue the branch names.
	found_during?: string | undefined
	// A filed Issue's classification, which its line leads with.
	filed_kind?: FiledKind | undefined
}

// The issues the run filed in this repository — the rows that lead their title with ✚.
function filed_numbers(notes: ReadonlyArray<BoardNote>): ReadonlySet<number> {
	const filed = notes.filter((note) => note.kind === 'filed').map((note) => Number(note.issue))

	return new Set(filed.filter((number) => Number.isSafeInteger(number)))
}

const run_board_note_filed = { filed_numbers }

export { run_board_note_filed }
export type { BoardNote, NoteKind }
