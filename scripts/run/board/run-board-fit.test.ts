import { styleText } from 'node:util'
import { describe, expect, it } from 'vitest'
import {
	run_board_fit,
	type FrameParts,
	type NotesPart,
	type PlanLine,
	type PlanSection,
	type YieldStage,
} from './run-board-fit'

// joshuafolkken/kit#3486: a live frame is kept within the terminal, so the header stays at the top;
// every line is counted by the rows it takes on screen. joshuafolkken/kit#3505: what gives way, and in
// which order. joshuafolkken/kit#4099: the footer, the legend, each open section's rows above its floor
// of three (`run-board-fit-floor.test.ts`), then down to its last row — a section at a time from the
// lowest, the notes at their own place — then the rows under the notes, the notes, the rows waiting on
// a decision, then the rest of the rows above them: not yet started, parked, running — each stage
// from its oldest — then the headings left (`run-board-fit-heads.test.ts`), and the thanks last of all.

const { ROW_INDENT, fit, height_of, whole } = run_board_fit
const HEADER = ['state', 'clock']
const LEGEND = ['', 'legend']
const FOOTER = ['', 'footer']
const WIDE = 80
const NO_NOTES: NotesPart = { head: [], lines: [], hidden: 0 }

// The line counting the cut rows, at the column every section's row starts at (joshuafolkken/kit#8257).
function more(count: number): string {
	return `${ROW_INDENT}more ${String(count)}`
}

function issue(number: number, stage: YieldStage = 'pending', at_ms?: number): PlanLine {
	return { text: `  ${String(number)}`, row: { stage, at_ms } }
}

function bare(text: string): PlanLine {
	return { text, row: undefined }
}

function section(lines: Array<PlanLine>, head = ['']): PlanSection {
	return { head, lines }
}

function parts_of(plan: Array<PlanSection>, extra: Partial<FrameParts> = {}): FrameParts {
	return { above: HEADER, plan, notes: NO_NOTES, legend: LEGEND, footer: [], ...extra }
}

function issues(count: number): PlanSection {
	return section(Array.from({ length: count }, (_, index) => issue(index + 1)))
}

function rows_of(lines: ReadonlyArray<string>, columns: number): number {
	return lines.reduce((sum, line) => sum + height_of(line, columns), 0)
}

function fit_wide(parts: FrameParts, rows: number): Array<string> {
	return fit(parts, { rows, columns: WIDE })
}

describe('run_board_fit.fit', () => {
	it('leaves a frame that fits as it is', () => {
		const parts = parts_of([issues(2)])

		expect(fit_wide(parts, 20)).toStrictEqual([...HEADER, '', '  1', '  2', ...LEGEND])
	})

	it('drops the legend, then cuts the plan from its end into one more line', () => {
		const lines = fit_wide(parts_of([issues(10)]), 7)

		expect(lines).toStrictEqual([...HEADER, '', '  1', '  2', '  3', more(7)])
	})

	it('counts the issue rows it hides, dropping a wave rule and an epic line left with none', () => {
		const wave = section([issue(2), bare('  📁 9'), issue(3)], ['', '── 1 ──'])
		const parts = parts_of([section([issue(1)]), wave])
		const lines = fit_wide(parts, 5)

		expect(lines).toStrictEqual([...HEADER, '', '  1', more(2)])
	})

	it('counts a wrapped line by the rows it takes, escapes and all', () => {
		const above = [...HEADER, styleText('dim', 'x'.repeat(25))]
		const lines = fit(parts_of([issues(10)], { above }), { rows: 14, columns: 10 })

		expect(lines.slice(0, 3)).toStrictEqual(above)
		expect(rows_of(lines, 10)).toBe(14)
		// The more line itself is wider than the pane, so it wraps and one more row gives way.
		expect(lines.at(-1)).toBe(more(4))
	})

	it('keeps the top of a frame when even the header is taller than the pane', () => {
		const parts = parts_of([issues(3)])

		expect(fit_wide(parts, 1)).toStrictEqual(['state'])
	})
})

// One frame holding every stage: two parked and two running rows mixed in the active section as they
// started, two notes past one already hidden, then under them a wave of two not yet started and two
// finished rows, the legend and the footer — 24 lines whole.
const NOTES: NotesPart = { head: ['', '── 📝 ──'], lines: ['  new', '  old'], hidden: 1 }
const ACTIVE = section([
	issue(1, 'running', 30),
	issue(3, 'parked', 10),
	issue(5, 'running', 40),
	issue(6, 'parked', 5),
])
const WAVE = section([issue(7), issue(8)], ['', '── 1 ──'])
const ENDED = section([issue(2, 'finished', 20), issue(4, 'finished', 10)], ['', 'D'])
const STAGED = parts_of([ACTIVE], { notes: NOTES, below: [WAVE, ENDED], footer: FOOTER })
// The active section down to its floor of three rows: its oldest parked row gives way first of all.
const KEPT_ACTIVE = ['', '  1', '  3', '  5']
const KEPT_NOTES = [...NOTES.head, '  new', '  old', more(1)]
const KEPT_WAVE = ['', '── 1 ──', '  7', '  8']
// The notes down to their newest, the oldest shown counted with the one already hidden.
const LAST_NOTE = [...NOTES.head, '  new', more(2)]

// The finished section down to its last row, the plan's cut rows counted under it.
function ended(hidden: number): Array<string> {
	return ['', 'D', '  2', more(hidden)]
}

describe('run_board_fit.fit order', () => {
	it('draws every part while the pane holds them', () => {
		expect(fit_wide(STAGED, 24)).toStrictEqual(whole(STAGED))
		expect(whole(STAGED)).toHaveLength(24)
	})

	it.each([
		['the footer first', 23, whole(STAGED).slice(0, -2)],
		['then the legend', 21, whole(STAGED).slice(0, -4)],
	])('gives way %s', (_, rows, lines) => {
		expect(fit_wide(STAGED, rows)).toStrictEqual(lines)
	})

	it('cuts an open section’s rows above its floor, then the finished rows under the notes', () => {
		const lines = [...HEADER, ...KEPT_ACTIVE, ...KEPT_NOTES, ...KEPT_WAVE, ...ended(2)]

		expect(fit_wide(STAGED, 19)).toStrictEqual(lines)
	})
})

describe('run_board_fit.fit order to the last row', () => {
	it('cuts each open section to its last row from the lowest, the notes at their own place', () => {
		const wave = ['', '── 1 ──', '  7']
		const kept = [...HEADER, ...KEPT_ACTIVE]

		expect(fit_wide(STAGED, 18)).toStrictEqual([...kept, ...KEPT_NOTES, ...wave, ...ended(3)])
		expect(fit_wide(STAGED, 17)).toStrictEqual([...kept, ...LAST_NOTE, ...wave, ...ended(3)])
		expect(fit_wide(STAGED, 15)).toStrictEqual([
			...HEADER,
			'',
			'  5',
			...LAST_NOTE,
			...wave,
			...ended(5),
		])
	})

	// joshuafolkken/kit#4099: a wave drawn under the notes gives way before them.
	it('then cuts the finished and the not yet started rows under the notes, then the last note', () => {
		const wave = ['', '── 1 ──', '  7', more(6)]

		expect(fit_wide(STAGED, 14)).toStrictEqual([...HEADER, '', '  5', ...LAST_NOTE, ...wave])
		expect(fit_wide(STAGED, 11)).toStrictEqual([...HEADER, '', '  5', more(7), ...LAST_NOTE])
		expect(fit_wide(STAGED, 8)).toStrictEqual([...HEADER, '', '  5', more(7)])
	})

	it('leads the plan’s more with a blank when no section is left above the notes', () => {
		const parts = parts_of([], { notes: NOTES, below: [WAVE] })

		expect(fit_wide(parts, 9)).toStrictEqual([...HEADER, '', more(2), ...LAST_NOTE])
	})
})

// joshuafolkken/kit#7281: an empty section's kept head draws no row, so `more N` stays with the plan.
describe('run_board_fit.fit an empty section under the plan', () => {
	it('counts the plan’s cut rows after its last row, not under an empty section’s head', () => {
		const empty = section([], ['', 'Q 0'])
		const lines = fit_wide(parts_of([issues(5)], { below: [empty] }), 9)

		expect(lines).toStrictEqual([...HEADER, '', '  1', '  2', '  3', more(2), '', 'Q 0'])
	})
})

// An open section gives way by stage, each from its oldest: the oldest parked row down to the floor,
// the other parked row and the running row started first down to its last, the running row started
// last of all.
describe('run_board_fit.fit order of the rows that stay longest', () => {
	it.each([
		['the oldest parked row', 19, ['', '  1', '  3', '  5']],
		['the other parked row', 16, ['', '  1', '  5']],
		['the running row that started first', 15, ['', '  5']],
	])('cuts %s first', (_, rows, plan) => {
		expect(fit_wide(STAGED, rows).slice(0, HEADER.length + plan.length)).toStrictEqual([
			...HEADER,
			...plan,
		])
	})

	it('cuts the running row started last after every other row', () => {
		expect(fit_wide(STAGED, 4)).toStrictEqual([...HEADER, '', more(8)])
	})
})

// joshuafolkken/kit#3815: the thanks are drawn right above the legend, and give way last of all.
const THANKS = ['', '  🙏 fish']

describe('run_board_fit.fit thanks', () => {
	it('drops the footer, the legend and every row before the thanks, drawn right above the legend', () => {
		const thanks = ['', '  🙏 fish  KittenLab']
		const parts = parts_of([issues(2)], { thanks, footer: FOOTER })
		const shown = [...HEADER, '', '  1', '  2']

		expect(fit_wide(parts, 11)).toStrictEqual([...shown, ...thanks, ...LEGEND, ...FOOTER])
		expect(fit_wide(parts, 10)).toStrictEqual([...shown, ...thanks, ...LEGEND])
		expect(fit_wide(parts, 8)).toStrictEqual([...shown, ...thanks])
		expect(fit_wide(parts, 6)).toStrictEqual([...HEADER, '', more(2), ...thanks])
	})
})

// joshuafolkken/kit#5395: the ⛽ usage gauges under the header give way whole, once each open section
// is down to its last row and before that row, and before the thanks.
describe('run_board_fit.fit usage', () => {
	it('drops the usage gauges before a section’s last row, and the thanks after every row', () => {
		const usage = { head: ['', '⛽'], lines: [{ text: '  claude', is_detail: false }] }
		const parts = parts_of([issues(2)], { usage, thanks: THANKS })
		const gauges = ['', '⛽', '  claude']
		const rows = ['', '  1', '  2']

		expect(fit_wide(parts, 10)).toStrictEqual([...HEADER, ...gauges, ...rows, ...THANKS])
		expect(fit_wide(parts, 8)).toStrictEqual([...HEADER, '', '  1', more(1), ...THANKS])
		expect(fit_wide(parts, 6)).toStrictEqual([...HEADER, '', more(2), ...THANKS])
	})
})

// joshuafolkken/kit#5710: the 📈 throughput rows stand between the header and the ⛽ usage gauges, and
// give way whole before them.
describe('run_board_fit.fit throughput', () => {
	it('draws the throughput above the usage gauges and drops it before them', () => {
		const throughput = { head: ['', '📈'], lines: [{ text: '  24h', is_detail: false }] }
		const usage = { head: ['', '⛽'], lines: [{ text: '  claude', is_detail: false }] }
		const parts = parts_of([issues(2)], { throughput, usage })
		const [rates, gauges] = [
			['', '📈', '  24h'],
			['', '⛽', '  claude'],
		]
		const [rows, last] = [
			['', '  1', '  2'],
			['', '  1', more(1)],
		]

		expect(fit_wide(parts, 11)).toStrictEqual([...HEADER, ...rates, ...gauges, ...rows])
		expect(fit_wide(parts, 8)).toStrictEqual([...HEADER, ...gauges, ...last])
		expect(fit_wide(parts, 5)).toStrictEqual([...HEADER, ...last])
	})
})

// joshuafolkken/kit#4099: the parts give way from the frame's bottom up — a running, a decision, a
// parked and a not-yet-started row above three notes, a 🔗 waiting and a finished row under them, the
// thanks, the legend and the footer — 24 lines whole.
const CROWDED_PLAN = section([
	issue(1, 'running', 5),
	issue(2, 'decision', 10),
	issue(3, 'parked', 10),
	issue(4),
])
const WAITING = section([issue(6, 'waiting', 20)], ['', 'W'])
const FINISHED = section([issue(5, 'finished', 10)], ['', 'D'])
const THREE_NOTES: NotesPart = { head: ['', 'N'], lines: ['  n1', '  n2', '  n3'], hidden: 0 }
const CROWDED = parts_of([CROWDED_PLAN], {
	notes: THREE_NOTES,
	below: [WAITING, FINISHED],
	thanks: THANKS,
	footer: FOOTER,
})
// The plan down to its floor of three rows: the row waiting on a decision gives way first of all.
const CROWDED_ROWS = [...HEADER, '', '  1', '  3', '  4']
const CROWDED_NOTE = ['', 'N', '  n1', more(2)]
const CROWDED_UNDER = ['', 'W', '  6', '', 'D', '  5']

describe('run_board_fit.fit order from the bottom up', () => {
	it('cuts the plan to its floor, then the notes and the plan to their last row', () => {
		const last = [...HEADER, '', '  1', ...CROWDED_NOTE, ...CROWDED_UNDER, more(3), ...THANKS]

		expect(whole(CROWDED)).toHaveLength(24)
		expect(fit_wide(CROWDED, 19)).toStrictEqual([
			...CROWDED_ROWS,
			...CROWDED_NOTE,
			...CROWDED_UNDER,
			more(1),
			...THANKS,
		])
		expect(fit_wide(CROWDED, 17)).toStrictEqual(last)
	})

	it('then cuts the finished and the 🔗 waiting rows under the notes before the last note', () => {
		const [plan, waiting] = [
			[...HEADER, '', '  1'],
			['', 'W', '  6', more(4)],
		]

		expect(fit_wide(CROWDED, 16)).toStrictEqual([...plan, ...CROWDED_NOTE, ...waiting, ...THANKS])
		expect(fit_wide(CROWDED, 13)).toStrictEqual([...plan, more(5), ...CROWDED_NOTE, ...THANKS])
	})
})

describe('run_board_fit.fit order from the bottom up, the last rows', () => {
	it.each([
		['the last note', 10, ['', '  1', more(5)]],
		['then the running row', 6, ['', more(6)]],
	])('cuts %s, the thanks kept', (_, rows, plan) => {
		expect(fit_wide(CROWDED, rows)).toStrictEqual([...HEADER, ...plan, ...THANKS])
	})

	it('cuts the thanks last of all', () => {
		expect(fit_wide(CROWDED, 4)).toStrictEqual([...HEADER, ...THANKS])
		expect(fit_wide(CROWDED, 3)).toStrictEqual(HEADER)
	})
})

// joshuafolkken/kit#4042: a folding section counts its own cut rows on its last line, not on the plan's
// `more N`, until its last row is cut and it goes.
const DONE_HEAD = ['', '── done ──']
const DONE = {
	...section(
		[issue(2, 'finished', 30), issue(3, 'finished', 20), issue(4, 'finished', 10)],
		DONE_HEAD,
	),
	fold: (cut: ReadonlyArray<PlanLine>): string => `  folded ${String(cut.length)}`,
}
const FOLDING = parts_of([section([issue(1, 'running', 5)]), DONE])
const RUNNING = [...HEADER, '', '  1']

describe('run_board_fit.fit folding section', () => {
	it('draws every row and no fold line while the pane holds them', () => {
		expect(fit_wide(FOLDING, 9)).toStrictEqual([...RUNNING, ...DONE_HEAD, '  2', '  3', '  4'])
	})

	it('folds the oldest rows into its own count, keeping its heading', () => {
		expect(fit_wide(FOLDING, 8)).toStrictEqual([...RUNNING, ...DONE_HEAD, '  2', '  folded 2'])
	})

	it('goes with its last row, the plan’s more counting every row it held', () => {
		expect(fit_wide(FOLDING, 7)).toStrictEqual([...RUNNING, more(3)])
	})
})

describe('run_board_fit.whole', () => {
	it('draws every part in its order, the notes counting the ones past their limit', () => {
		const notes = { head: ['', 'notes'], lines: ['  a'], hidden: 2 }
		const lines = whole(parts_of([issues(1)], { notes, footer: FOOTER }))
		const drawn_notes = ['', 'notes', '  a', more(2)]

		expect(lines).toStrictEqual([...HEADER, '', '  1', ...drawn_notes, ...LEGEND, ...FOOTER])
	})
})

describe('run_board_fit.height_of', () => {
	it('counts a line by its width on screen, an empty one as one row', () => {
		expect(height_of('', WIDE)).toBe(1)
		expect(height_of('x'.repeat(21), 10)).toBe(3)
		expect(height_of('🔨'.repeat(5), 10)).toBe(1)
		const colored = styleText('red', 'x'.repeat(10))

		expect(height_of(colored, 10)).toBe(1)
	})
})
