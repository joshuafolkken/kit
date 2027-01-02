import { describe, expect, it } from 'vitest'
import { run_board_render_section } from './render/run-board-render-section'
import {
	run_board_fit,
	type DetailPart,
	type FrameParts,
	type NotesPart,
	type PlanLine,
	type PlanSection,
	type SectionKey,
	type YieldStage,
} from './run-board-fit'
import { run_board_fold } from './run-board-fold'
import { run_board_hit } from './run-board-hit'
import { run_board_hit_mark } from './run-board-hit-mark'

// joshuafolkken/kit#4172: a live board's sections fold and unfold with one key each; a folded section
// is one ▸ line saying what it holds, and the lines it gave up go to the other sections.

const { KEYS_LINE, bounded, fold_parts, keys_of, toggled } = run_board_fold
const { columns_rule, heading_lines, keyed } = run_board_render_section
const { width_of } = run_board_fit
const HEADER = ['state']
const WIDE = 80
const RULE_WIDTH = 50
const NONE: ReadonlySet<SectionKey> = new Set()
const ALL: ReadonlyArray<SectionKey> = [
	'throughput',
	'usage',
	'lanes',
	'agents',
	'decision',
	'processes',
	'findings',
	'queued',
	'waiting',
	'done',
]
const NO_NOTES: NotesPart = { head: [], lines: [], hidden: 0 }
const LANES = '🧵 lanes'
const AGENTS = '🤖 agents'
const QUEUED = '⏳ queued'
const WAITING = '🔗 waiting'
const FINDINGS = '📌 findings'
const PROCESSES = '💻 processes'
const DECISION = '🙋 decision'
const GROUPS = '▶ 1.0 ── 🌐 2.0'
const USAGE = '⛽ usage'
const USAGE_SUMMARY = 'Claude 42/68 · Codex 45'
const THROUGHPUT = '📈 throughput'
const THROUGHPUT_SUMMARY = '24h 4.0/h · 7d 2.9/h'

function rows(count: number, stage: YieldStage): Array<PlanLine> {
	return Array.from({ length: count }, (_, index) => ({
		text: `  ${stage} ${String(index + 1)}`,
		row: { stage, at_ms: undefined },
	}))
}

function section(label: string, key: SectionKey, lines: Array<PlanLine>): PlanSection {
	return { head: heading_lines(label), lines, label, key }
}

function parts_of(extra: Partial<FrameParts>): FrameParts {
	return { above: HEADER, plan: [], notes: NO_NOTES, legend: [], footer: [], ...extra }
}

function below_parts(): FrameParts {
	const queued = section(QUEUED, 'queued', rows(6, 'pending'))

	return parts_of({ below: [queued, section(WAITING, 'waiting', rows(2, 'waiting'))] })
}

function shut(label: string, summary: string): string {
	return `▸ ${label} ── ${summary} ──`.padEnd(RULE_WIDTH, '─')
}

// The columns a rule takes before its CPU label.
function before_cpu(rule: string): number {
	return width_of(rule.slice(0, rule.indexOf('💪')))
}

function opened(plan: PlanSection): string {
	return fold_parts(parts_of({ plan: [plan] }), NONE).plan[0]?.head.at(-1) ?? ''
}

describe('run_board_fold.toggled', () => {
	it.each([
		{ key: 't', section: 'throughput' },
		{ key: 'u', section: 'usage' },
		{ key: 'l', section: 'lanes' },
		{ key: 'g', section: 'agents' },
		{ key: 'h', section: 'decision' },
		{ key: 'p', section: 'processes' },
		{ key: 'f', section: 'findings' },
		{ key: 'q', section: 'queued' },
		{ key: 'w', section: 'waiting' },
		{ key: 'd', section: 'done' },
	])('folds $section with $key and unfolds it with $key again', ({ key, section: name }) => {
		const folded = toggled(NONE, key)

		expect([...folded]).toStrictEqual([name])
		expect(toggled(folded, key).size).toBe(0)
	})

	it('folds every section with a, unfolds them all once every one is folded', () => {
		const every = toggled(toggled(NONE, 'q'), 'a')

		expect(every).toStrictEqual(new Set(ALL))
		expect(toggled(every, 'a').size).toBe(0)
	})

	it('leaves a key that names no section as it was', () => {
		const folded = toggled(NONE, 'q')

		expect(toggled(folded, 'x')).toBe(folded)
	})
})

describe('run_board_fold.fold_parts open', () => {
	it('leads an open rule with ▾ and keeps every column label over its cells', () => {
		const rule = columns_rule(LANES, [{ label: '💪 CPU', start: 20 }])
		const marked = opened({
			head: ['', rule],
			lines: rows(1, 'running'),
			label: LANES,
			key: 'lanes',
		})

		expect(marked.startsWith(`▾ ${LANES} ─`)).toBe(true)
		expect(before_cpu(marked)).toBe(before_cpu(rule))
	})

	it('gives a section drawn under a blank line alone a ▾ rule of its own', () => {
		const marked = opened({ head: [''], lines: rows(1, 'running'), label: LANES, key: 'lanes' })

		expect(marked).toBe(`▾ ${LANES} `.padEnd(RULE_WIDTH, '─'))
	})

	it('leaves a section no key folds as it was', () => {
		const decision: PlanSection = { head: heading_lines(DECISION), lines: rows(1, 'decision') }

		expect(fold_parts(parts_of({ plan: [decision] }), new Set(ALL)).plan).toStrictEqual([decision])
	})

	it('leads a labeled section no key folds with a rule, as wide as the rule it had', () => {
		const head = heading_lines(DECISION)
		const decision: PlanSection = { head, lines: rows(1, 'decision'), label: DECISION }
		const drawn =
			fold_parts(parts_of({ plan: [decision] }), new Set(ALL)).plan[0]?.head.at(-1) ?? ''

		expect(drawn.startsWith(`─ ${DECISION} ─`)).toBe(true)
		expect(width_of(drawn)).toBe(width_of(head.at(-1) ?? ''))
	})
})

// The section the arrows scroll: its open ▾ drawn ▼; a folded one has no rows to scroll and keeps ▸.
describe('run_board_fold.fold_parts active', () => {
	it('leads the active open section with ▼, every other with ▾', () => {
		const below = fold_parts(below_parts(), NONE, false, 'queued').below ?? []
		const leads = below.map((part) => part.head.at(-1)?.slice(0, 2))

		expect(leads).toStrictEqual(['▼ ', '▾ '])
	})

	it('keeps the ▸ of an active section that is folded', () => {
		const [queued] = fold_parts(below_parts(), new Set(['queued']), false, 'queued').below ?? []

		expect(queued?.head).toStrictEqual(['', shut(QUEUED, '6')])
	})
})

describe('run_board_fold.fold_parts folded', () => {
	it('folds a section to one ▸ line counting its rows', () => {
		const [queued] = fold_parts(below_parts(), new Set(['queued'])).below ?? []

		expect(queued?.head).toStrictEqual(['', shut(QUEUED, '6')])
		expect(queued?.lines).toStrictEqual([])
	})

	it('counts the findings past the limit on the folded line', () => {
		const notes: NotesPart = { head: heading_lines(FINDINGS), lines: ['  a', '  b'], hidden: 3 }
		const folded = fold_parts(parts_of({ notes: { ...notes, label: FINDINGS } }), new Set(ALL))

		expect(folded.notes.head).toStrictEqual(['', shut(FINDINGS, '5')])
	})

	it('folds no findings when there are none', () => {
		const notes: NotesPart = {
			head: heading_lines(FINDINGS),
			lines: [],
			hidden: 0,
			label: FINDINGS,
		}

		expect(fold_parts(parts_of({ notes }), new Set(ALL)).notes).toStrictEqual(notes)
	})

	it('says each group of the folded processes', () => {
		const processes: DetailPart = {
			head: heading_lines(PROCESSES),
			lines: [{ text: '  ▶ backlogrun', is_detail: false }],
			label: PROCESSES,
			summary: GROUPS,
		}
		const folded = fold_parts(parts_of({ processes }), new Set(ALL)).processes

		expect(folded?.head).toStrictEqual(['', shut(PROCESSES, GROUPS)])
		expect(folded?.lines).toStrictEqual([])
	})
})

describe('run_board_fold.fold_parts usage', () => {
	it('folds the usage gauges to their percents', () => {
		const usage: DetailPart = {
			head: heading_lines(USAGE),
			lines: [{ text: '  claude  42%', is_detail: false }],
			label: USAGE,
			summary: USAGE_SUMMARY,
		}
		const folded = fold_parts(parts_of({ usage }), new Set(['usage'])).usage

		expect(folded?.head).toStrictEqual(['', shut(USAGE, USAGE_SUMMARY)])
		expect(folded?.lines).toStrictEqual([])
	})
})

describe('run_board_fold.fold_parts agents', () => {
	it('folds the agents section to its count of sessions, and opens it led by ▾', () => {
		const agents: DetailPart = {
			head: heading_lines(`${AGENTS} 3`),
			lines: [{ text: '  🔄      22″  kit-main', is_detail: false }],
			label: AGENTS,
			summary: '3',
		}
		const folded = fold_parts(parts_of({ agents }), new Set(['agents'])).agents
		const open = fold_parts(parts_of({ agents }), NONE).agents

		expect(folded?.head).toStrictEqual(['', shut(AGENTS, '3')])
		expect(folded?.lines).toStrictEqual([])
		expect(open?.head.at(-1)?.startsWith(`▾ ${AGENTS} 3 ─`)).toBe(true)
	})
})

// joshuafolkken/kit#5710: the 📈 throughput section folds, opens and widens like the usage gauges.
describe('run_board_fold throughput', () => {
	const throughput: DetailPart = {
		head: heading_lines(THROUGHPUT),
		lines: [{ text: '  24h  ▁▂▃', is_detail: false }],
		label: THROUGHPUT,
		summary: THROUGHPUT_SUMMARY,
	}

	it('folds the throughput to each row’s closes per hour, and opens it led by ▾', () => {
		const folded = fold_parts(parts_of({ throughput }), new Set(['throughput'])).throughput
		const open = fold_parts(parts_of({ throughput }), NONE).throughput

		expect(folded?.head).toStrictEqual(['', shut(THROUGHPUT, THROUGHPUT_SUMMARY)])
		expect(open?.head.at(-1)?.startsWith(`▾ ${THROUGHPUT}`)).toBe(true)
	})

	it('runs the throughput rule on to the frame’s rule width', () => {
		const lines = bounded(parts_of({ throughput, rule_width: WIDE }), { folded: NONE })

		expect(width_of(lines.find((line) => line.includes(THROUGHPUT)) ?? '')).toBe(WIDE)
	})
})

describe('run_board_fold.fold_parts long summary', () => {
	it('ends a folded line on a rule even where its summary runs past the rule width', () => {
		const summary = GROUPS.repeat(RULE_WIDTH)
		const processes: DetailPart = {
			head: heading_lines(PROCESSES),
			lines: [],
			label: PROCESSES,
			summary,
		}
		const folded = fold_parts(parts_of({ processes }), new Set(ALL)).processes

		expect(folded?.head.at(-1)).toBe(`▸ ${PROCESSES} ── ${summary} ──`)
	})
})

describe('run_board_fold.bounded', () => {
	it('draws a frame as it was where nobody folds anything', () => {
		const parts = below_parts()

		expect(bounded(parts, {})).toStrictEqual(run_board_fit.whole(parts))
	})

	it('gives the lines a folded section freed to the rows the pane had cut', () => {
		const parts = below_parts()
		const size = { rows: 7, columns: WIDE }
		const open = bounded(parts, { size, folded: NONE })

		expect(open.some((line) => line.includes('waiting 1'))).toBe(false)
		expect(bounded(parts, { size, folded: new Set(['queued']) })).toStrictEqual([
			...HEADER,
			'',
			shut(QUEUED, '6'),
			'',
			`▾ ${WAITING} `.padEnd(RULE_WIDTH, '─'),
			'  waiting 1',
			'  waiting 2',
		])
	})
})

describe('run_board_render_section.keyed', () => {
	it('names the key a section folds with', () => {
		const [done] = keyed('done', [{ head: [''], lines: rows(1, 'finished') }])

		expect(done?.key).toBe('done')
	})

	// joshuafolkken/kit#5520: an open section's rule counts its rows, an epic's own line not among them.
	it('counts the rows a labeled section holds on its rule', () => {
		const epic = { text: '    📁 10', row: undefined }
		const [queued] = keyed('queued', [section(QUEUED, 'queued', [epic, ...rows(3, 'pending')])])

		expect(queued?.head).toStrictEqual(heading_lines(`${QUEUED} 3`))
	})
})

describe('run_board_fold.fold_parts open counted', () => {
	it('keeps the count after the label on an open rule, as wide as the rule it leads', () => {
		const head = heading_lines(`${QUEUED} 3`)
		const marked = opened({ head, lines: rows(3, 'pending'), label: QUEUED, key: 'queued' })

		expect(marked.startsWith(`▾ ${QUEUED} 3 ─`)).toBe(true)
		expect(width_of(marked)).toBe(width_of(head.at(-1) ?? ''))
	})
})

describe('run_board_fold.bounded rule width', () => {
	it('runs every rule, open or folded, on to the frame’s rule width', () => {
		const lines = bounded({ ...below_parts(), rule_width: WIDE }, { folded: new Set(['queued']) })

		expect(lines.filter((line) => line.includes('─')).map((line) => width_of(line))).toStrictEqual([
			WIDE,
			WIDE,
		])
	})

	it('leaves a rule already past the rule width as it is', () => {
		const lines = bounded({ ...below_parts(), rule_width: 1 }, {})

		expect(lines).toStrictEqual(run_board_fit.whole(below_parts()))
	})
})

describe('run_board_fold.fold_parts clickable', () => {
	const lanes = section(LANES, 'lanes', rows(1, 'running'))
	const decision: PlanSection = {
		head: heading_lines(DECISION),
		lines: rows(1, 'decision'),
		label: DECISION,
	}

	function heads(is_clickable: boolean): Array<string> {
		const { plan } = fold_parts(parts_of({ plan: [lanes, decision] }), NONE, is_clickable)

		return plan.map((part) => part.head.at(-1) ?? '')
	}

	it('marks a head a click folds with its section’s key, drawn as the head no click reads', () => {
		const [head = ''] = heads(true)

		expect(run_board_hit_mark.unmarked(head)).toBe(heads(false)[0])
		expect(
			run_board_hit.hits_in([head], [1]).map((hit) => [hit.action, hit.is_head]),
		).toStrictEqual([['l', true]])
	})

	it('marks no head of a section no key folds', () => {
		expect(heads(true)[1]).toBe(heads(false)[1])
	})
})

describe('run_board_fold.KEYS_LINE', () => {
	it('names every key once', () => {
		expect(KEYS_LINE).toBe(
			' t u l g h p f q w d: fold · a: all · ↑↓/wheel: scroll · s: sound · Ctrl-C: quit',
		)
	})
})

// joshuafolkken/kit#9198: the footer's key line, its sound item marked where the board reads clicks.
function none_folded(): ReadonlySet<SectionKey> {
	return NONE
}

describe('run_board_fold.keys_of', () => {
	const hits = { current: { hits: [], columns: 0 } }

	it('names no key where nothing is folded', () => {
		expect(keys_of({ folded: undefined, hits })).toStrictEqual([])
	})

	it('names the key line as written where the board reads no click', () => {
		expect(keys_of({ folded: none_folded })).toStrictEqual([KEYS_LINE])
	})

	it('marks only s: sound for a click as s, drawn as the key line', () => {
		const [line = ''] = keys_of({ folded: none_folded, hits })
		const read = run_board_hit.hits_in([line], [1])

		expect(run_board_hit_mark.unmarked(line)).toBe(KEYS_LINE)
		expect(read.map((hit) => hit.action)).toStrictEqual(['s'])
	})
})
