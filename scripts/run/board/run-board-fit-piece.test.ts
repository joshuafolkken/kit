import { describe, expect, it } from 'vitest'
import { run_board_fit_piece } from './run-board-fit-piece'

// A run of folded or empty open sections stands as one block: such a head right under another drops
// its blank.

const { headed, joined, piece_of } = run_board_fit_piece
const FOLDED = { is_folded: true }
const EMPTY = { is_empty: true }

describe('run_board_fit_piece.headed', () => {
	const lanes = piece_of(['', 'LANES'], { key: 'lanes' })
	const pieces = [piece_of(['']), lanes, piece_of(['more']), piece_of(['', 'Q'], { key: 'queued' })]

	it('keeps every piece while no heading is cut', () => {
		expect(headed(pieces, { heads: false, lanes_heads: false })).toStrictEqual(pieces)
	})

	it('keeps the lanes’ pieces alone, then none', () => {
		expect(headed(pieces, { heads: true, lanes_heads: false })).toStrictEqual([lanes])
		expect(headed(pieces, { heads: true, lanes_heads: true })).toStrictEqual([])
	})
})

describe('run_board_fit_piece.joined', () => {
	it('drops the blank of a folded head right under another folded head', () => {
		const pieces = [piece_of(['', '▸ A'], FOLDED), piece_of(['', '▸ B'], FOLDED)]

		expect(joined(pieces)).toStrictEqual(['', '▸ A', '▸ B'])
	})

	it('keeps the blank of a folded head under an open section', () => {
		const pieces = [piece_of(['', 'A', 'row']), piece_of(['', '▸ B'], FOLDED)]

		expect(joined(pieces)).toStrictEqual(['', 'A', 'row', '', '▸ B'])
	})

	it('skips a piece that draws nothing, so the folded heads around it stand together', () => {
		const pieces = [piece_of(['', '▸ A'], FOLDED), piece_of([]), piece_of(['', '▸ B'], FOLDED)]

		expect(joined(pieces)).toStrictEqual(['', '▸ A', '▸ B'])
	})

	it('keeps the blank of an open section under a folded head', () => {
		const pieces = [piece_of(['', '▸ A'], FOLDED), piece_of(['', 'B'])]

		expect(joined(pieces)).toStrictEqual(['', '▸ A', '', 'B'])
	})

	it('drops the blank of an empty open head right under a folded head', () => {
		const pieces = [piece_of(['', '▸ A'], FOLDED), piece_of(['', '▾ B 0'], EMPTY)]

		expect(joined(pieces)).toStrictEqual(['', '▸ A', '▾ B 0'])
	})

	it('drops the blank of a folded head right under an empty open head', () => {
		const pieces = [piece_of(['', '▾ A 0'], EMPTY), piece_of(['', '▸ B'], FOLDED)]

		expect(joined(pieces)).toStrictEqual(['', '▾ A 0', '▸ B'])
	})

	it('keeps the blank of an open section with rows under an empty open head', () => {
		const pieces = [
			piece_of(['', '▾ A 0'], EMPTY),
			piece_of(['', '▾ B', 'row'], { is_empty: false }),
		]

		expect(joined(pieces)).toStrictEqual(['', '▾ A 0', '', '▾ B', 'row'])
	})
})
