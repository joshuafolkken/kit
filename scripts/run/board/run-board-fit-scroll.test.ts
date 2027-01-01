import { describe, expect, it } from 'vitest'
import { run_board_fit_cut, type Cut } from './run-board-fit-cut'
import { run_board_fit_scroll, type ScrollHolder } from './run-board-fit-scroll'
import type { FrameParts, PlanLine, PlanSection } from './run-board-fit-types'

// A scrolled section shifts its window over the rows it gives way in: with `g` of its `n` rows cut and
// an offset `k`, the first `g - k` and the last `k` are cut, so the count cut stays as it was.

const { holder_of, scrolls, shifted } = run_board_fit_scroll
const ROWS = 5
const CUT_ROWS = 3

function line(text: string): PlanLine {
	return { text, row: undefined }
}

const LINES = Array.from({ length: ROWS }, (_, index) => line(`q${String(index)}`))
const QUEUED: PlanSection = { head: ['queued'], lines: LINES, key: 'queued' }

function parts_of(notes_folded = false): FrameParts {
	return {
		above: [],
		plan: [QUEUED],
		notes: { head: ['notes'], lines: ['a', 'b', 'c'], hidden: 0, is_folded: notes_folded },
		legend: [],
		footer: [],
	}
}

// The order the rows give way in: the last row first, as a plan cuts its newest.
const ORDER: ReadonlyArray<unknown> = LINES.toReversed()

function cut_with(rows: ReadonlyArray<PlanLine>, notes = 0): Cut {
	return { ...run_board_fit_cut.cut_of([], 0), rows: new Set(rows), notes }
}

// The first `CUT_ROWS` of the order cut: rows q4, q3, q2.
const CUT = cut_with(LINES.slice(ROWS - CUT_ROWS))

function holder_at(offset: number): ScrollHolder {
	return { current: { offsets: { queued: offset } } }
}

function texts(cut: Cut): Array<string> {
	return [...cut.rows].map((row) => row.text).toSorted((left, right) => left.localeCompare(right))
}

describe('run_board_fit_scroll.shifted', () => {
	it('leaves the cut as it is at offset 0', () => {
		const holder = holder_at(0)

		expect(shifted(parts_of(), ORDER, CUT, holder)).toStrictEqual({ ...CUT, notes_shift: 0 })
		expect(holder.current).toStrictEqual({ active: undefined, target: 'queued', offsets: {} })
	})

	it('shifts the window by the offset, the count cut kept', () => {
		const shift = shifted(parts_of(), ORDER, CUT, holder_at(1))

		expect(texts(shift)).toStrictEqual(['q0', 'q3', 'q4'])
	})

	it('clamps the offset to the rows cut and writes it back', () => {
		const holder = holder_at(ROWS * 2)
		const shift = shifted(parts_of(), ORDER, CUT, holder)

		expect(texts(shift)).toStrictEqual(['q0', 'q1', 'q2'])
		expect(holder.current.offsets).toStrictEqual({ queued: CUT_ROWS })
	})

	it('shifts the findings’ notes by their offset, never past the notes cut', () => {
		const holder: ScrollHolder = { current: { active: 'findings', offsets: { findings: 5 } } }
		const shift = shifted(parts_of(), ORDER, cut_with([], 2), holder)

		expect([shift.notes_shift, holder.current.target]).toStrictEqual([2, 'findings'])
	})

	it('shifts no note of folded findings', () => {
		const holder: ScrollHolder = { current: { offsets: { findings: 1 } } }

		expect(shifted(parts_of(true), ORDER, cut_with([], 2), holder).notes_shift).toBe(0)
	})

	it('returns the cut as it is where the board scrolls none', () => {
		expect(shifted(parts_of(), ORDER, CUT, undefined)).toBe(CUT)
	})

	it('starts a holder at the top with no section active', () => {
		expect(holder_of()).toStrictEqual({ current: { offsets: {} } })
	})
})

describe('run_board_fit_scroll.scrolls', () => {
	it.each(['throughput', 'usage', 'processes', 'agents'] as const)('never scrolls %s', (key) => {
		expect(scrolls(key)).toBe(false)
	})

	it.each(['lanes', 'decision', 'findings', 'queued', 'waiting', 'done'] as const)(
		'scrolls %s',
		(key) => {
			expect(scrolls(key)).toBe(true)
		},
	)
})
