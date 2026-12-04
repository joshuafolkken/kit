import type { HeadStage } from './run-board-fit-order'

// The parts of a `run:board` frame between the header and the thanks, joined top to bottom
// (`run-board-fit.ts`). A folded section is its `['', rule]` head alone, as is an open one with nothing
// under it; a run of such heads stands as one block, no blank between them.

// A part's lines as drawn, whether it is a head alone spaced tight — folded, or open and empty — and
// the key of the section it is.
interface Piece {
	lines: ReadonlyArray<string>
	is_tight: boolean
	key: string | undefined
}

function piece_of(
	lines: ReadonlyArray<string>,
	part: {
		is_folded?: boolean | undefined
		is_empty?: boolean | undefined
		key?: string | undefined
	} = {},
): Piece {
	return { lines, is_tight: part.is_folded === true || part.is_empty === true, key: part.key }
}

// The pieces left as the headings give way to the thanks, every row cut before them: the lanes' alone
// (the 🏠 runs among them), then none. Dropped before `joined`, so no blank outlives its heading.
function headed(pieces: ReadonlyArray<Piece>, cut: Record<HeadStage, boolean>): Array<Piece> {
	if (cut.lanes_heads) return []

	return pieces.filter((piece) => !cut.heads || piece.key === 'lanes')
}

// A tight head right under another tight head drops the blank it is led by.
function tightened(piece: Piece, before: Piece | undefined): ReadonlyArray<string> {
	const is_tight = piece.is_tight && before?.is_tight === true && piece.lines[0] === ''

	return is_tight ? piece.lines.slice(1) : piece.lines
}

// The pieces drawn, top to bottom, a piece that draws nothing standing between none.
function joined(pieces: ReadonlyArray<Piece>): Array<string> {
	const drawn = pieces.filter((piece) => piece.lines.length > 0)

	return drawn.flatMap((piece, index) => tightened(piece, drawn[index - 1]))
}

const run_board_fit_piece = { headed, joined, piece_of }

export { run_board_fit_piece }
export type { Piece }
