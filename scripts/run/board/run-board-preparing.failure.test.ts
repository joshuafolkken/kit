import { describe, expect, it } from 'vitest'
import { run_board_cells, type Cells } from './run-board-cells'
import type { Layer } from './run-board-layer'
import { run_board_preparing, type Failure } from './run-board-preparing'

// A failed preparation told in the preparing mark's box, in its place and style: from the first frame
// that draws it for `FAILURE_SHOWN_MS` of the frames' time, then gone, the frame loop woken as it goes;
// the preparing mark itself wins over it. No time passes for real.

const { FAILED, FAILURE_SHOWN_MS, WORDS, layer, mark_of } = run_board_preparing
const SIZE = { rows: 17, columns: 100 }
const START_MS = 50_000

function text_of(cells: Cells): string {
	return [...cells.chars].map((char) => run_board_cells.char_text(char)).join('')
}

// The layer telling of `failure`, a preparing mark due where `is_preparing`.
function told_by(failure: Failure | undefined, is_preparing = false): Layer {
	return layer(
		mark_of(),
		() => is_preparing,
		() => failure,
	)
}

// What a frame at `at_ms` shows of the layer: the box's words, or none.
function shown_at(drawn: Layer, at_ms: number): string | undefined {
	const canvas = run_board_cells.cells_of(SIZE)

	drawn.draw(canvas, at_ms)
	const text = text_of(canvas)

	return [WORDS, FAILED].find((words) => text.includes(words))
}

describe('run_board_preparing.layer — a failure told for its time', () => {
	it('shows the failure for its time from the first frame that draws it, then nothing', () => {
		const told = told_by({ from_ms: undefined })
		const moments = [0, 1, FAILURE_SHOWN_MS - 1, FAILURE_SHOWN_MS, FAILURE_SHOWN_MS + 1]

		expect(moments.map((ms) => shown_at(told, START_MS + ms))).toStrictEqual([
			FAILED,
			FAILED,
			FAILED,
			undefined,
			undefined,
		])
	})

	it('wakes the frame loop as the failure goes, and for nothing after', () => {
		const told = told_by({ from_ms: undefined })

		expect(told.next_change_ms(START_MS)).toBe(Infinity)
		shown_at(told, START_MS)
		expect(told.next_change_ms(START_MS)).toBe(START_MS + FAILURE_SHOWN_MS)
		expect(told.next_change_ms(START_MS + FAILURE_SHOWN_MS)).toBe(Infinity)
	})
})

describe('run_board_preparing.layer — what wins, and the box', () => {
	it('draws the preparing mark over a failure, and nothing with no failure', () => {
		const layers = [told_by({ from_ms: undefined }, true), layer(mark_of(), () => false)]
		const drawn = [...layers, told_by(undefined)].map((told) => shown_at(told, START_MS))

		expect(drawn).toStrictEqual([WORDS, undefined, undefined])
	})

	it('fits the failure in the box the other words take', () => {
		expect(FAILED.length).toBeLessThanOrEqual(run_board_preparing.LOADING.length)
	})
})
