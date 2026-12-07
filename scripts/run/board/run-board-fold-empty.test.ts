import { describe, expect, it } from 'vitest'
import { run_board_render_section } from './render/run-board-render-section'
import type { FrameParts, PlanLine, PlanSection, SectionKey } from './run-board-fit'
import { run_board_fold } from './run-board-fold'

// An open section with nothing under its heading is marked empty, so it is spaced as a folded one
// (`run-board-fit-piece.ts`); one with rows, or one folded, is not.

const { fold_parts } = run_board_fold
const { heading_lines } = run_board_render_section
const NONE: ReadonlySet<SectionKey> = new Set()
const ROW: PlanLine = { text: '  waiting 1', row: { stage: 'waiting', at_ms: undefined } }

function section(label: string, key: SectionKey, lines: Array<PlanLine>): PlanSection {
	return { head: heading_lines(label), lines, label, key }
}

const PARTS: FrameParts = {
	above: [],
	plan: [],
	below: [section('⏳ queued', 'queued', []), section('🔗 waiting', 'waiting', [ROW])],
	notes: { head: [], lines: [], hidden: 0 },
	legend: [],
	footer: [],
}

describe('run_board_fold.fold_parts empty', () => {
	it('marks an open section with no lines empty and one with rows not', () => {
		const [queued, waiting] = fold_parts(PARTS, NONE).below ?? []

		expect(queued?.is_empty).toBe(true)
		expect(waiting?.is_empty).toBe(false)
	})

	it('marks a folded section folded, not empty', () => {
		const [queued] = fold_parts(PARTS, new Set(['queued'])).below ?? []

		expect(queued?.is_folded).toBe(true)
		expect(queued?.is_empty).toBeUndefined()
	})
})
