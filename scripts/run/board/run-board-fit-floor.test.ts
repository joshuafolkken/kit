import { describe, expect, it } from 'vitest'
import {
	run_board_fit,
	type DetailPart,
	type FrameParts,
	type PlanLine,
	type PlanSection,
	type SectionKey,
	type YieldStage,
} from './run-board-fit'

// A short pane takes an open section's rows down to its last three, then the folded `▸` headings from
// the lowest — their rows counted on the plan's `more N` — then each open section down to its last row
// from the lowest, and only then the rest in its own order: a person would rather see three rows of an
// open section than a closed one's heading.

const { fit, whole } = run_board_fit
const WIDE = 80
const HEADER = ['HEADER state', 'HEADER clock']
const LANES_HEAD = ['', 'LANES']
const DONE_HEAD = ['', 'DONE']
const NOTES_HEAD = ['', 'NOTES']
const DECISION = '▸ DECISION 2'
const QUEUED = '▸ QUEUED 4'
const WAITING = '▸ WAITING 3'

function issue(number: number, stage: YieldStage, at_ms: number): PlanLine {
	return { text: `  #${String(number)}`, row: { stage, at_ms } }
}

function more(hidden: number): string {
	return `  more ${String(hidden)}`
}

function folded(head: string, key: SectionKey, folded_rows?: number): PlanSection {
	return { head: ['', head], lines: [], key, is_folded: true, folded_rows }
}

function done_of(count: number): PlanSection {
	const numbers = Array.from({ length: count }, (_, index) => index + 1)

	return {
		head: DONE_HEAD,
		key: 'done',
		lines: numbers.map((number) => issue(100 + number, 'finished', number)),
		fold: (cut) => `  … ${String(cut.length)} more`,
	}
}

const LANES: PlanSection = {
	head: LANES_HEAD,
	key: 'lanes',
	lines: [issue(1, 'running', 1), issue(2, 'running', 2)],
}
const KEPT_LANES = [...LANES_HEAD, '  #1', '  #2']

function parts_of(extra: Partial<FrameParts> = {}): FrameParts {
	return {
		above: HEADER,
		more,
		plan: [LANES],
		notes: { head: [], lines: [], hidden: 0 },
		legend: [],
		footer: [],
		...extra,
	}
}

function fit_wide(parts: FrameParts, rows: number): Array<string> {
	return fit(parts, { rows, columns: WIDE })
}

// An open done of six rows under the notes, the queued and the 🔗 waiting folded above it and the
// decision folded in the plan.
const NOTES = { head: NOTES_HEAD, lines: ['  note new', '  note old'], hidden: 0 }
const SHORT = parts_of({
	plan: [LANES, folded(DECISION, 'decision', 2)],
	notes: NOTES,
	below: [folded(QUEUED, 'queued', 4), folded(WAITING, 'waiting', 3), done_of(6)],
	legend: ['', 'LEGEND'],
	footer: ['', 'FOOTER'],
})
const KEPT_NOTES = [...NOTES_HEAD, '  note new', '  note old']
const FLOORED_DONE = [...DONE_HEAD, '  #104', '  #105', '  #106', '  … 3 more']

describe('run_board_fit.fit open sections down to their floor', () => {
	it('cuts an open done down to its last three rows while the folded headings stay', () => {
		const folds = ['', QUEUED, WAITING]
		const frame = [...HEADER, ...KEPT_LANES, '', DECISION, ...KEPT_NOTES, ...folds, ...FLOORED_DONE]

		expect(whole(SHORT)).toHaveLength(27)
		expect(fit_wide(SHORT, 21)).toStrictEqual(frame)
	})

	it('cuts nothing from a section of three rows before the folded headings', () => {
		const parts = parts_of({ plan: [], below: [folded(QUEUED, 'queued'), done_of(3)] })
		const done = [...DONE_HEAD, '  #101', '  #102', '  #103']

		expect(fit_wide(parts, 9)).toStrictEqual([...HEADER, '', QUEUED, ...done])
		expect(fit_wide(parts, 8)).toStrictEqual([...HEADER, ...done])
	})
})

describe('run_board_fit.fit folded headings before the floor', () => {
	it('drops the folded headings under the notes, counting their rows on the plan’s more', () => {
		const frame = [...HEADER, ...KEPT_LANES, '', DECISION, ...KEPT_NOTES, ...FLOORED_DONE, more(7)]

		expect(fit_wide(SHORT, 20)).toStrictEqual(frame)
	})

	it('drops the folded heading above the notes next, its rows counted too', () => {
		const frame = [...HEADER, ...KEPT_LANES, ...KEPT_NOTES, ...FLOORED_DONE, more(9)]

		expect(fit_wide(SHORT, 17)).toStrictEqual(frame)
	})

	it('drops the lowest folded heading first, its blank with it', () => {
		const parts = parts_of({ below: [folded(QUEUED, 'queued'), folded(WAITING, 'waiting')] })

		expect(whole(parts)).toStrictEqual([...HEADER, ...KEPT_LANES, '', QUEUED, WAITING])
		expect(fit_wide(parts, 8)).toStrictEqual([...HEADER, ...KEPT_LANES, '', QUEUED])
		expect(fit_wide(parts, 7)).toStrictEqual([...HEADER, ...KEPT_LANES])
	})
})

describe('run_board_fit.fit lanes', () => {
	it('keeps every row of an open lanes section of more than three while the others give way', () => {
		const numbers = [1, 2, 3, 4, 5]
		const lanes = { ...LANES, lines: numbers.map((number) => issue(number, 'running', number)) }
		const parts = parts_of({
			plan: [lanes],
			notes: NOTES,
			below: [folded(QUEUED, 'queued', 4), done_of(5)],
		})
		const done = [...DONE_HEAD, '  #103', '  #104', '  #105', '  … 2 more', more(4)]
		const kept = [...LANES_HEAD, ...numbers.map((number) => `  #${String(number)}`)]

		expect(whole(parts)).toHaveLength(22)
		expect(fit_wide(parts, 20)).toStrictEqual([...HEADER, ...kept, ...KEPT_NOTES, ...done])
	})

	it('keeps a folded lanes heading', () => {
		const parts = parts_of({
			plan: [folded('▸ LANES', 'lanes')],
			below: [folded(QUEUED, 'queued')],
		})

		expect(fit_wide(parts, 4)).toStrictEqual([...HEADER, '', '▸ LANES'])
	})
})

describe('run_board_fit.fit below the floor', () => {
	it('cuts the last rows of an open done in order once every folded heading is gone', () => {
		const done = [...DONE_HEAD, '  #105', '  #106', '  … 4 more']
		const frame = [...HEADER, ...KEPT_LANES, ...KEPT_NOTES, ...done, more(9)]

		expect(fit_wide(SHORT, 16)).toStrictEqual(frame)
	})

	it('cuts the done before the last note, every row it held counted on the plan’s more', () => {
		const notes = [...NOTES_HEAD, '  note new', `${run_board_fit.ROW_INDENT}more 1`]

		expect(fit_wide(SHORT, 11)).toStrictEqual([...HEADER, ...KEPT_LANES, more(15), ...notes])
	})
})

function detail(head: string, text?: string): DetailPart {
	const lines = text === undefined ? [] : [{ text, is_detail: false }]

	return { head: ['', head], lines, is_folded: text === undefined }
}

describe('run_board_fit.fit folded detail headings', () => {
	it('drops the folded processes, usage and throughput headings from the lowest', () => {
		const [throughput, usage, processes] = [detail('▸ T'), detail('▸ U'), detail('▸ P')]
		const parts = parts_of({ throughput, usage, processes })

		expect(whole(parts)).toStrictEqual([...HEADER, '', '▸ T', '▸ U', ...KEPT_LANES, '', '▸ P'])
		expect(fit_wide(parts, 10)).toStrictEqual([...HEADER, '', '▸ T', '▸ U', ...KEPT_LANES])
		expect(fit_wide(parts, 8)).toStrictEqual([...HEADER, '', '▸ T', ...KEPT_LANES])
		expect(fit_wide(parts, 6)).toStrictEqual([...HEADER, ...KEPT_LANES])
	})

	it('draws the usage alone once the folded throughput heading is gone, before any note', () => {
		const [usage, usage_alone] = [detail('U', '  panel'), detail('U', '  gauge')]
		const notes = { head: ['', 'N'], lines: ['  note'], hidden: 0 }
		const parts = parts_of({ throughput: detail('▸ T'), usage, usage_alone, notes })
		const kept = [...HEADER, '', 'U', '  gauge', ...KEPT_LANES, ...notes.head, '  note']

		expect(fit_wide(parts, 13)).toStrictEqual(kept)
	})
})
