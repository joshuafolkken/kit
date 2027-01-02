import { describe, expect, it } from 'vitest'
import {
	run_board_fit,
	type DetailPart,
	type FrameParts,
	type PlanLine,
	type PlanSection,
	type YieldStage,
} from './run-board-fit'

// A short pane gives way in the order a person asked for: the empty lane seats from the last before
// any section's last row, the processes before the queued rows and the throughput, the rows waiting on
// a decision before the throughput, then the throughput, the usage gauges, the working lane rows after
// every other row, the headings left (`run-board-fit-heads.test.ts`), and the 🙏 thanks last of all. A
// run of folded sections stands as one block, no blank between them.

const { fit, whole } = run_board_fit
const WIDE = 80
const TEXT = {
	footer: 'FOOTER',
	legend: 'LEGEND',
	seat_two: 'seat two',
	seat_one: 'seat one',
	done: 'done row',
	waiting: 'waiting row',
	detail: 'process detail',
	group: 'process group',
	queued: 'queued row',
	note: 'note row',
	decision: 'decision row',
	throughput: 'throughput row',
	usage: 'usage row',
	agents: 'agent session',
	lane: 'lane row',
	thanks: 'THANKS',
} as const
const HEADER = 'HEADER'
const FOLDED_THROUGHPUT = '▸ THROUGHPUT'
const QUEUED_HEAD = 'QUEUED'
const AGENTS_HEAD = 'AGENTS'
const FOLDED_LANES = '▸ LANES'
const FOLDED_DECISION = '▸ DECISION'

function row(text: string, stage: YieldStage): PlanLine {
	return { text, row: { stage, at_ms: undefined } }
}

function seat(text: string): PlanLine {
	return { text, row: { stage: 'running', at_ms: undefined }, is_seat: true }
}

function section(head: string, lines: Array<PlanLine>): PlanSection {
	return { head: ['', head], lines }
}

function detail(head: string, lines: Array<string>, is_folded = false): DetailPart {
	return { head: ['', head], lines: lines.map((text) => ({ text, is_detail: false })), is_folded }
}

function plan_of(): Array<PlanSection> {
	return [
		{
			...section('LANES', [row(TEXT.lane, 'running'), seat(TEXT.seat_one), seat(TEXT.seat_two)]),
			key: 'lanes',
		},
		section('DECISION', [row(TEXT.decision, 'decision')]),
	]
}

function below_of(): Array<PlanSection> {
	return [
		section(QUEUED_HEAD, [row(TEXT.queued, 'pending')]),
		section('WAITING', [row(TEXT.waiting, 'waiting')]),
		section('DONE', [row(TEXT.done, 'finished')]),
	]
}

function parts_of(): FrameParts {
	const processes = detail('PROCESSES', [TEXT.group])

	return {
		above: [HEADER],
		throughput: detail('THROUGHPUT', [TEXT.throughput]),
		usage: detail('USAGE', [TEXT.usage]),
		plan: plan_of(),
		agents: detail(AGENTS_HEAD, [TEXT.agents]),
		processes: {
			...processes,
			lines: [...processes.lines, { text: TEXT.detail, is_detail: true }],
		},
		notes: { head: ['', 'NOTES'], lines: [TEXT.note], hidden: 0 },
		below: below_of(),
		thanks: ['', TEXT.thanks],
		legend: ['', TEXT.legend],
		footer: ['', TEXT.footer],
	}
}

function folded_parts(): FrameParts {
	return {
		above: [HEADER],
		throughput: detail(FOLDED_THROUGHPUT, [], true),
		usage: detail('▸ USAGE', [], true),
		plan: [
			{ head: ['', FOLDED_LANES], lines: [], is_folded: true },
			{ head: ['', FOLDED_DECISION], lines: [], is_folded: true },
		],
		notes: { head: [], lines: [], hidden: 0 },
		below: [section(QUEUED_HEAD, [row(TEXT.queued, 'pending')])],
		legend: [],
		footer: [],
	}
}

// The tallest pane that no longer draws `text`.
function gone_at(parts: FrameParts, text: string): number {
	const tallest = whole(parts).length
	const rows = Array.from({ length: tallest }, (_, index) => tallest - index)

	return rows.find((count) => !fit(parts, { rows: count, columns: WIDE }).includes(text)) ?? 0
}

describe('run_board_fit.fit give-way order', () => {
	const parts = parts_of()

	it('cuts every part in the order asked for, the thanks last', () => {
		const heights = Object.values(TEXT).map((text) => gone_at(parts, text))

		expect(heights).toStrictEqual(heights.toSorted((left, right) => right - left))
	})

	it.each([
		[TEXT.seat_two, TEXT.seat_one],
		[TEXT.seat_one, TEXT.done],
		[TEXT.group, TEXT.queued],
		[TEXT.group, TEXT.throughput],
		[TEXT.decision, TEXT.throughput],
		[TEXT.throughput, TEXT.usage],
		[TEXT.usage, TEXT.agents],
		[TEXT.agents, TEXT.lane],
		[TEXT.lane, TEXT.thanks],
	])('cuts %s before %s', (first, then) => {
		expect(gone_at(parts, first)).toBeGreaterThan(gone_at(parts, then))
	})

	it('stands the agents right under the lanes', () => {
		const lines = whole(parts)

		expect(lines.slice(lines.indexOf(TEXT.seat_two) + 1).slice(0, 3)).toStrictEqual([
			'',
			AGENTS_HEAD,
			TEXT.agents,
		])
	})

	it('keeps the thanks while any lane row is drawn', () => {
		const frame = fit(parts, { rows: gone_at(parts, TEXT.seat_one), columns: WIDE })

		expect(frame).toContain(TEXT.lane)
		expect(frame).toContain(TEXT.thanks)
	})
})

describe('run_board_fit.whole folded sections', () => {
	it('draws adjacent folded sections with no blank between them', () => {
		const folded = ['▸ USAGE', FOLDED_LANES, FOLDED_DECISION]

		expect(whole(folded_parts())).toStrictEqual([
			HEADER,
			'',
			FOLDED_THROUGHPUT,
			...folded,
			'',
			QUEUED_HEAD,
			TEXT.queued,
		])
	})

	it('keeps the blank before a folded section under an open one', () => {
		const parts = { ...folded_parts(), usage: detail('USAGE', [TEXT.usage]) }
		const opened = ['', 'USAGE', TEXT.usage, '']

		expect(whole(parts).slice(0, 7)).toStrictEqual([HEADER, '', FOLDED_THROUGHPUT, ...opened])
	})
})
