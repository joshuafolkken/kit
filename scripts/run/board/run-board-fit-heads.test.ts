import { describe, expect, it } from 'vitest'
import {
	run_board_fit,
	type FrameParts,
	type NotesPart,
	type PlanLine,
	type PlanSection,
	type SectionKey,
} from './run-board-fit'

// joshuafolkken/kit#9228: the headings a pane too short for every row would keep — one with a tail, a
// folded lanes one — and the plan's `more N` give way before the 🙏 thanks: every other heading first,
// then the lanes'. Where nobody is thanked they stay as they were. An open heading drawn with no row
// (`queued 0`) and every other folded heading give way earlier, before an open section's last rows
// (`run-board-fit-floor.test.ts`), and the working lane rows after every other row.

const { ROW_INDENT, fit, whole } = run_board_fit
const HEADER = ['state', 'version', 'project']
const WIDE = 80
const THANKS = ['', 'THANKS']
const LANES_HEAD = ['', 'LANES']
const QUEUED_HEAD = ['', 'QUEUED 0']
const LANES_FRAME = [...HEADER, ...LANES_HEAD, ...THANKS]
const THANKED_ALONE = [...HEADER, ...THANKS]
const NO_NOTES: NotesPart = { head: [], lines: [], hidden: 0 }
const ROW: PlanLine = { text: 'row', row: { stage: 'running', at_ms: undefined } }
const MORE = `${ROW_INDENT}more 2`
const LANES: PlanSection = { head: LANES_HEAD, lines: [ROW, { ...ROW }], key: 'lanes', tail: '1/6' }
const FOLDED_RUNS = '▸ RUNS'
const FOLDED_LANES = '▸ LANES'
const FOLDED_QUEUED = '▸ QUEUED'
const FOLDED_DECISION = '▸ DECISION'
const FOLDED_FINDINGS = '▸ FINDINGS'
const EMPTY_QUEUED: PlanSection = { head: QUEUED_HEAD, lines: [], key: 'queued' }
const TAILED_QUEUED: PlanSection = { ...EMPTY_QUEUED, lines: [{ ...ROW }], tail: '⏳' }

function parts_of(extra: Partial<FrameParts> = {}): FrameParts {
	return {
		above: HEADER,
		plan: [LANES],
		notes: NO_NOTES,
		below: [EMPTY_QUEUED],
		thanks: THANKS,
		legend: [],
		footer: [],
		...extra,
	}
}

function folded(head: string, key: SectionKey): PlanSection {
	return { head: ['', head], lines: [], key, is_folded: true }
}

function fit_wide(parts: FrameParts, rows: number): Array<string> {
	return fit(parts, { rows, columns: WIDE })
}

const THANKLESS: ReadonlyArray<[string, Partial<FrameParts>]> = [
	['undefined', { thanks: undefined }],
	['empty', { thanks: [] }],
]
const WORKING = [...HEADER, ...LANES_HEAD, ROW.text, ROW.text]
const KEPT = [...HEADER, ...LANES_HEAD, MORE]

describe('run_board_fit.fit headings before the thanks', () => {
	it('drops the empty queued heading before the working lane rows', () => {
		expect(whole(parts_of())).toContain(QUEUED_HEAD[1])
		expect(fit_wide(parts_of(), 10)).toStrictEqual([...WORKING, ...THANKS])
	})

	it('keeps the lanes heading and more N beside the thanks once the lane rows are gone', () => {
		expect(fit_wide(parts_of(), 8)).toStrictEqual([...KEPT, ...THANKS])
	})

	it('drops more N with the other headings, before the lanes heading', () => {
		expect(fit_wide(parts_of(), 7)).toStrictEqual(LANES_FRAME)
	})

	it.each([6, 5])('drops the lanes heading next, at %i rows', (rows) => {
		expect(fit_wide(parts_of(), rows)).toStrictEqual(THANKED_ALONE)
	})

	it('drops the thanks last, then clamps the header', () => {
		expect(fit_wide(parts_of(), 4)).toStrictEqual(HEADER)
		expect(fit_wide(parts_of(), 2)).toStrictEqual(HEADER.slice(0, 2))
	})

	it('drops a queued heading with a tail before the lanes heading', () => {
		expect(fit_wide(parts_of({ below: [TAILED_QUEUED] }), 9)).toStrictEqual(LANES_FRAME)
	})

	it('drops more N and the blank leading it where no heading is left', () => {
		const parts = parts_of({ plan: [{ ...LANES, tail: undefined }], below: [] })

		expect(fit_wide(parts, 7)).toStrictEqual([...HEADER, '', MORE, ...THANKS])
		expect(fit_wide(parts, 6)).toStrictEqual(THANKED_ALONE)
	})
})

describe('run_board_fit.fit folded headings before the thanks', () => {
	const lanes = [folded(FOLDED_RUNS, 'lanes'), folded(FOLDED_LANES, 'lanes')]
	const parts = parts_of({
		plan: [...lanes, folded(FOLDED_DECISION, 'decision')],
		notes: { head: ['', FOLDED_FINDINGS], lines: [], hidden: 0, is_folded: true },
		below: [folded(FOLDED_QUEUED, 'queued')],
	})
	const block = ['', FOLDED_RUNS, FOLDED_LANES]

	it('draws every folded heading as one block while it fits', () => {
		const others = [FOLDED_DECISION, FOLDED_FINDINGS, FOLDED_QUEUED]

		expect(fit_wide(parts, 11)).toStrictEqual([...HEADER, ...block, ...others, ...THANKS])
	})

	it('drops the others from the lowest, the runs and lanes block kept, then that block', () => {
		const others = [FOLDED_DECISION, FOLDED_FINDINGS]

		expect(fit_wide(parts, 10)).toStrictEqual([...HEADER, ...block, ...others, ...THANKS])
		expect(fit_wide(parts, 9)).toStrictEqual([...HEADER, ...block, FOLDED_DECISION, ...THANKS])
		expect(fit_wide(parts, 8)).toStrictEqual([...HEADER, ...block, ...THANKS])
		expect(fit_wide(parts, 7)).toStrictEqual(THANKED_ALONE)
	})
})

describe('run_board_fit.fit wrapped thanks', () => {
	const wrapped = ['', 'THANKS one', '       two']

	it('drops the headings for every line of the thanks, and the thanks whole', () => {
		const parts = parts_of({ thanks: wrapped })

		expect(fit_wide(parts, 8)).toStrictEqual([...HEADER, ...LANES_HEAD, ...wrapped])
		expect(fit_wide(parts, 6)).toStrictEqual([...HEADER, ...wrapped])
		expect(fit_wide(parts, 5)).toStrictEqual(HEADER)
	})
})

describe('run_board_fit.fit headings with nobody thanked', () => {
	it.each(THANKLESS)('keeps the lanes heading and more N where the thanks are %s', (_, extra) => {
		const parts = parts_of(extra)

		expect(fit_wide(parts, 8)).toStrictEqual(WORKING)
		expect(fit_wide(parts, 6)).toStrictEqual(KEPT)
		expect(fit_wide(parts, 5)).toStrictEqual(KEPT.slice(0, 5))
	})

	it('drops a folded heading before an open section’s last rows, then keeps the headings', () => {
		const parts = parts_of({ below: [folded(FOLDED_QUEUED, 'queued')], thanks: [] })

		expect(fit_wide(parts, 8)).toStrictEqual([...HEADER, ...LANES_HEAD, ROW.text, ROW.text])
		expect(fit_wide(parts, 6)).toStrictEqual([...HEADER, ...LANES_HEAD, MORE])
	})
})
