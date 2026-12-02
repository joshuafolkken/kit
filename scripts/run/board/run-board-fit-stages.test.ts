import { describe, expect, it } from 'vitest'
import {
	run_board_fit,
	type FrameParts,
	type PlanLine,
	type PlanSection,
	type SectionKey,
	type YieldStage,
} from './run-board-fit'

// The whole order a short pane gives way in: each open section down to its last three rows from the
// lowest, the findings' notes at their own place (A); the empty lane seats from the last (B); the
// folded headings holding no row (C), then those holding rows (D); the open headings drawn with no row
// (E); each open section down to its last row from the lowest (F); then the rest, the working lanes'
// rows — running, paused, waiting on a person, and a 🏠 run's — after every other row, the lanes
// heading kept for its tallies.

const { fit, whole } = run_board_fit
const WIDE = 80
const LANES_RULE = '── lanes'
const RUNS_RULE = '── 🏠 runs'
const FIVE = [1, 2, 3, 4, 5]
const TEXT = {
	home: 'home run',
	running: 'lane running',
	asking: 'lane asking',
	parked: 'lane parked',
	empty: '▸ empty 0',
	held: '▸ held 4',
	queued: '── queued 0',
} as const

function row(text: string, stage: YieldStage, at_ms?: number): PlanLine {
	return { text, row: { stage, at_ms } }
}

function seat(text: string): PlanLine {
	return { text, row: { stage: 'running', at_ms: undefined }, is_seat: true }
}

function open(name: string, key: SectionKey, stage: YieldStage): PlanSection {
	const lines = FIVE.map((number) => row(`${name} ${String(number)}`, stage, number))

	return { head: ['', name.toUpperCase()], lines, key }
}

function folded(head: string, key: SectionKey, folded_rows: number): PlanSection {
	return { head: ['', head], lines: [], key, is_folded: true, folded_rows }
}

const RUNS: PlanSection = {
	head: ['', RUNS_RULE],
	lines: [row(TEXT.home, 'running', 3)],
	key: 'lanes',
}
const LANES: PlanSection = {
	head: ['', LANES_RULE],
	lines: [
		row(TEXT.running, 'running', 1),
		row(TEXT.asking, 'running', 2),
		row(TEXT.parked, 'parked', 1),
		seat('seat one'),
		seat('seat two'),
	],
	key: 'lanes',
	tail: '1/6',
}
const PARTS: FrameParts = {
	above: ['HEADER'],
	plan: [RUNS, LANES, open('decision', 'decision', 'decision'), folded(TEXT.empty, 'waiting', 0)],
	notes: {
		head: ['', 'FINDINGS'],
		lines: [6, 5, 4, 3, 2, 1].map((number) => `finding ${String(number)}`),
		hidden: 0,
	},
	below: [
		folded(TEXT.held, 'findings', 4),
		{ head: ['', TEXT.queued], lines: [], key: 'queued' },
		open('done', 'done', 'finished'),
	],
	legend: ['LEGEND'],
	footer: ['FOOTER'],
}

// The tallest pane that no longer draws `text`.
function gone_at(text: string): number {
	const tallest = whole(PARTS).length
	const rows = Array.from({ length: tallest }, (_, index) => tallest - index)

	return rows.find((count) => !fit(PARTS, { rows: count, columns: WIDE }).includes(text)) ?? 0
}

const STAGES: ReadonlyArray<[string, ReadonlyArray<string>]> = [
	['A', ['done 1', 'done 2', 'finding 1', 'finding 2', 'finding 3', 'decision 1', 'decision 2']],
	['B', ['seat two', 'seat one']],
	['C', [TEXT.empty]],
	['D', [TEXT.held]],
	['E', [TEXT.queued]],
	['F', ['done 3', 'done 4', 'finding 4', 'finding 5', 'decision 3', 'decision 4']],
	['the rest', ['done 5', 'finding 6', 'decision 5', TEXT.parked]],
	['the working lanes last', [TEXT.running, TEXT.asking, TEXT.home]],
]

describe('run_board_fit.fit whole order', () => {
	const heights = STAGES.map(([, texts]) => texts.map((text) => gone_at(text)))

	it('gives each line way in the order of its stage, every stage before the next', () => {
		const flat = heights.flat()

		expect(flat).toStrictEqual(flat.toSorted((left, right) => right - left))
	})

	it.each(STAGES.slice(1).map(([name], index) => [name, index]))(
		'gives way at %s only once the stage before it is done',
		(_, index) => {
			expect(Math.min(...(heights[index] ?? []))).toBeGreaterThan(
				Math.max(...(heights[index + 1] ?? [])),
			)
		},
	)

	it('keeps the lanes heading, its tallies on the rule, after every row', () => {
		const last = fit(PARTS, { rows: gone_at(TEXT.home), columns: WIDE })

		expect(last).toContain(LANES_RULE)
		expect(last).not.toContain(RUNS_RULE)
	})
})
