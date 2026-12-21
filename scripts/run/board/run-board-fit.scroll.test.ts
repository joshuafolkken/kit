import { describe, expect, it } from 'vitest'
import { run_board_fit, type FrameParts, type PlanLine, type PlanSection } from './run-board-fit'
import { run_board_fit_scroll, type ScrollHolder } from './run-board-fit-scroll'

// A live frame drawn with a scroll: the section a person scrolled shifts its window over the rows it
// gives way in, the count cut and the frame's height kept, each offset clamped and written back. A
// window shifted onto a row that wraps cuts one more row, never the frame's bottom.

const { ROW_INDENT, fit, height_of } = run_board_fit
const HEADER = ['state', 'clock']
const WIDE = 80
const ROWS = 7
const QUEUED_ROWS = 10
const NOTE_COUNT = 5
const LONG_WIDTH = 20

function more(count: number): string {
	return `${ROW_INDENT}more ${String(count)}`
}

function issue(text: string): PlanLine {
	return { text, row: { stage: 'pending', at_ms: undefined } }
}

function row_text(number: number, long_at: number | undefined): string {
	return number === long_at ? `  ${'x'.repeat(LONG_WIDTH)}` : `  ${String(number)}`
}

function queued(long_at?: number): PlanSection {
	const lines = Array.from({ length: QUEUED_ROWS }, (_, index) =>
		issue(row_text(index + 1, long_at)),
	)

	return { head: [''], lines, key: 'queued' }
}

function parts_of(plan: Array<PlanSection>, extra: Partial<FrameParts> = {}): FrameParts {
	return {
		above: HEADER,
		plan,
		notes: { head: [], lines: [], hidden: 0 },
		legend: ['', 'legend'],
		footer: [],
		...extra,
	}
}

function holder(offsets: ScrollHolder['current']['offsets']): ScrollHolder {
	return { current: { ...run_board_fit_scroll.holder_of().current, offsets } }
}

describe('run_board_fit.fit with a scroll', () => {
	it('draws the frame as it was where nothing is scrolled, the target written back', () => {
		const scroll = holder({})
		const lines = fit(parts_of([queued()]), { rows: ROWS, columns: WIDE }, scroll)

		expect(lines).toStrictEqual([...HEADER, '', '  1', '  2', '  3', more(7)])
		expect(scroll.current).toStrictEqual({ active: undefined, target: 'queued', offsets: {} })
	})

	it('shifts a scrolled section’s window down, the count cut kept', () => {
		const lines = fit(parts_of([queued()]), { rows: ROWS, columns: WIDE }, holder({ queued: 2 }))

		expect(lines).toStrictEqual([...HEADER, '', '  3', '  4', '  5', more(7)])
	})

	it('clamps an offset past the cut rows to them and writes it back', () => {
		const scroll = holder({ queued: 99 })
		const lines = fit(parts_of([queued()]), { rows: ROWS, columns: WIDE }, scroll)

		expect(lines).toStrictEqual([...HEADER, '', '  8', '  9', '  10', more(7)])
		expect(scroll.current.offsets).toStrictEqual({ queued: 7 })
	})

	it('shifts the findings’ notes, the newest cut for an older one', () => {
		const texts = Array.from({ length: NOTE_COUNT }, (_, index) => `  n${String(index + 1)}`)
		const notes = { head: ['', 'N'], lines: texts, hidden: 0 }
		const size = { rows: ROWS, columns: WIDE }
		const lines = fit(parts_of([], { notes }), size, holder({ findings: 1 }))

		expect(lines).toStrictEqual([...HEADER, '', 'N', '  n2', '  n3', more(3)])
	})

	it('cuts one more row, never the frame’s bottom, where the window shows a row that wraps', () => {
		const columns = 12
		const lines = fit(parts_of([queued(4)]), { rows: ROWS, columns }, holder({ queued: 1 }))

		expect(lines).toStrictEqual([...HEADER, '', '  2', '  3', more(8)])
		expect(lines.reduce((sum, line) => sum + height_of(line, columns), 0)).toBeLessThanOrEqual(ROWS)
	})
})

// Home, End or ↑ / ↓ with Ctrl jump past either end (`run-board-scroll.ts`); the frame clamps it.
describe('run_board_fit.fit with a jump', () => {
	it('draws a jump to the bottom as the section’s last rows, its offset clamped to the cut', () => {
		const scroll = holder({ queued: Number.MAX_SAFE_INTEGER })
		const lines = fit(parts_of([queued()]), { rows: ROWS, columns: WIDE }, scroll)

		expect(lines).toStrictEqual([...HEADER, '', '  8', '  9', '  10', more(7)])
		expect(scroll.current.offsets).toStrictEqual({ queued: 7 })
	})
})
