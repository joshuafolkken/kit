import { stripVTControlCharacters } from 'node:util'
import {
	NEEDS_DECISION_LABEL,
	NEEDS_HUMAN_MERGE_LABEL,
	RUN_STALLED_LABEL,
} from '#scripts/issue/issue-labels'
import { describe, expect, it } from 'vitest'
import { run_board_render_fixture } from './render/run-board-render-fixture'
import { run_board_fixture } from './run-board-fixture'
import { run_board_github } from './run-board-github'
import { run_board_layout, type BoardLayout, type BoardPlan } from './run-board-layout'
import { run_board_layout_rows } from './run-board-layout-rows'
import { run_board_parked_lane } from './run-board-parked-lane'
import { run_board_root_layout } from './run-board-root-layout'
import { run_board_single } from './run-board-single'
import { run_board_tick } from './tick/run-board-tick'
import { run_board_wire_fixture } from './wire/run-board-wire-fixture'
import { run_board_wire_keyed, type WireLists } from './wire/run-board-wire-keyed'
import { run_board_wire_rows } from './wire/run-board-wire-rows'

// joshuafolkken/kit#9263: a handed-off single run parked for a decision had no 🙋 row — its hold is
// released and its issue is outside the plan. Its open lane and its issue's label are read instead.

const { LOCAL, START, harness, plan_titled } = run_board_fixture
const { PLAN_RETRY_MS, gather_github } = run_board_github
const { FRESH_STATE, tick } = run_board_tick
const { MINUTE, NOW, header, lines_of } = run_board_render_fixture
const { crossed } = run_board_wire_fixture
const ISSUE = 9258
const TITLE = 'Parked single run'
const QUESTION = 'Which of the two shapes?'
const OPEN_LANES: ReadonlySet<string> = new Set([String(ISSUE)])
const NOT_DRAWN: ReadonlySet<number> = new Set()

function plan_labelled(...labels: ReadonlyArray<string>): BoardPlan {
	const plan = plan_titled(TITLE)

	return {
		...plan,
		context: {
			...plan.context,
			titles: new Map([[ISSUE, TITLE]]),
			open_numbers: new Set([ISSUE]),
		},
		labels: new Map([[ISSUE, [...labels]]]),
		decision_questions: new Map([[ISSUE, QUESTION]]),
	}
}

const PARKED = plan_labelled(NEEDS_DECISION_LABEL)
const CLEARED = plan_labelled()

describe('run_board_parked_lane.rows_of', () => {
	it('returns the parked run of an open lane as one row with its question', () => {
		const rows = run_board_parked_lane.rows_of(PARKED, OPEN_LANES, NOT_DRAWN)

		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ number: ISSUE, title: TITLE, state: 'human' })
		expect(rows[0]?.reason?.tail).toContain(QUESTION)
	})

	it.each([
		['the label is cleared', CLEARED],
		['the issue is not in the listing', { ...PARKED, labels: new Map() }],
		['the label is needs-human-merge', plan_labelled(NEEDS_HUMAN_MERGE_LABEL)],
		['the label is run:stalled', plan_labelled(RUN_STALLED_LABEL)],
	])('returns none where %s', (_name, plan) => {
		expect(run_board_parked_lane.rows_of(plan, OPEN_LANES, NOT_DRAWN)).toStrictEqual([])
	})

	it('returns none where the lane is not open', () => {
		expect(run_board_parked_lane.rows_of(PARKED, new Set(), NOT_DRAWN)).toStrictEqual([])
	})

	it('returns none where another row draws the issue', () => {
		expect(run_board_parked_lane.rows_of(PARKED, OPEN_LANES, new Set([ISSUE]))).toStrictEqual([])
	})
})

function layout_of(plan: BoardPlan): BoardLayout {
	return run_board_layout.layout_of(plan, new Map(), { open_lanes: OPEN_LANES })
}

function people_numbers(layout: BoardLayout): Array<number> {
	return run_board_layout_rows.people_of(layout).map((row) => row.number)
}

describe('run_board_layout.layout_of — a parked single run', () => {
	it('puts it among the decision rows until its label is cleared', () => {
		expect(people_numbers(layout_of(PARKED))).toStrictEqual([ISSUE])
		expect(people_numbers(layout_of(CLEARED))).toStrictEqual([])
	})

	it('draws it once where it also blocks a planned child', () => {
		const blocker = {
			number: ISSUE,
			title: TITLE,
			labels: [NEEDS_DECISION_LABEL],
			need: 'decide' as const,
			blocks: [1],
		}

		expect(people_numbers(layout_of({ ...PARKED, decision_blockers: [blocker] }))).toStrictEqual([
			ISSUE,
		])
	})
})

describe('run:board — where a parked single run’s row is drawn', () => {
	it('leaves a resumed run that still has its label to its own row', () => {
		const span = {
			invocation: `fullrun #${String(ISSUE)}`,
			started_ms: NOW - MINUTE,
			ended_ms: undefined,
		}
		const root = run_board_single.root_of(span, [])
		const lane_states = { own: new Map(), earlier: new Map(), unknown: [] }
		const local = { lane_states, singles: root === undefined ? [] : [root] }
		const read = { titles: new Map(), labels: new Map() }
		const layout = run_board_root_layout.layout_of(layout_of(PARKED), local, read)

		expect(layout.singles?.map((single) => single.row.number)).toStrictEqual([ISSUE])
		expect(layout.blockers).toStrictEqual([])
	})

	it('crosses to the Web board as the same lines', () => {
		const layout = layout_of(PARKED)
		const lists = crossed(run_board_wire_keyed.lists_of(run_board_wire_rows.trimmed(layout)))
		const back = run_board_wire_keyed.layout_of(lists as WireLists)
		const restored = back === undefined ? back : run_board_wire_rows.restored(back)
		const lines = lines_of(header({ layout }))

		expect(lines.join('\n')).toContain(QUESTION)
		expect(lines_of(header({ layout: restored }))).toStrictEqual(lines)
	})
})

const ENDED = { ...LOCAL, ended_ms: START, closing: new Set(OPEN_LANES) }

describe('run:board — a single run parked after the drawn run ended', () => {
	it('draws its question, and drops it once the label is cleared', async () => {
		const { ports, frames, clock } = harness(ENDED, [PARKED, CLEARED])
		const chat = { ...ports, form: 'chat' as const }
		const parked = await tick(FRESH_STATE, chat)

		expect(stripVTControlCharacters(frames.at(-1) ?? '')).toContain(QUESTION)

		clock.now_ms += PLAN_RETRY_MS
		await tick(parked, chat)

		expect(stripVTControlCharacters(frames.at(-1) ?? '')).not.toContain(QUESTION)
	})
})

describe('run_board_github.gather_github — an ended run whose plan landed', () => {
	it.each([
		{ name: 'reads again at the interval with an open lane', local: ENDED, wait: 0, reads: 1 },
		{ name: 'does not read before the interval', local: ENDED, wait: -1, reads: 0 },
		{
			name: 'does not read with no open lane',
			local: { ...ENDED, closing: new Set<string>() },
			wait: 0,
			reads: 0,
		},
	])('$name', async ({ local, wait, reads }) => {
		const { ports, read_plan } = harness(local, [CLEARED])
		const state = { ...FRESH_STATE, plan: PARKED, attempted_ms: START, fetched_ms: START }
		const now_ms = START + PLAN_RETRY_MS + wait

		await gather_github(state, { ports, local, now_ms, pace: 'settled' })

		expect(read_plan).toHaveBeenCalledTimes(reads)
	})
})
