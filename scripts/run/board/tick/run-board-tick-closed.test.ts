import type { ClosedAnswer } from '#scripts/run/board/run-board-closed'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import type { BoardPlan } from '#scripts/run/board/run-board-layout'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { describe, expect, it } from 'vitest'
import { run_board_tick } from './run-board-tick'

// joshuafolkken/kit#3451: a board opened after a run's children closed drew them from the stream alone —
// three `child-launch` events and nothing else — as `🏁 3439` with no title and no time. A child the
// open listing no longer holds is read closed from GitHub once, then drawn with its title, its time and
// whether it merged.

const { LOCAL, START, harness } = run_board_fixture
const { FRESH_STATE, PLAN_RETRY_MS, tick } = run_board_tick
const CHILDREN = [3439, 3444, 3446]
const TIME_PATTERN = String.raw`\d\d-\d\d \d\d:\d\d`
const LAUNCHED_AT = '2026-10-08T08:00:00.000Z'
// A close after launch ensures the terminal row keeps its elapsed duration.
const CLOSED_MS = Date.parse('2026-10-08T08:45:48.000Z')

function launch(issue: number, pos: number): RunEvent {
	return { pos, at: LAUNCHED_AT, kind: 'child-launch', text: `#${String(issue)} launched` }
}

const LOCAL_CLOSED = { ...LOCAL, events: CHILDREN.map((issue, index) => launch(issue, index + 1)) }
// A listing read whole, holding none of the children.
const PLAN: BoardPlan = {
	waves: { waves: [], unreached: [] },
	tracked: new Map(),
	context: { repo: 'joshuafolkken/kit', titles: new Map(), open_numbers: new Set() },
	labels: new Map(),
}

function merged_closed(
	issues: ReadonlyArray<number>,
	labels: ReadonlyArray<string> = [],
	closed_ms = CLOSED_MS,
): ClosedAnswer {
	const closed = new Map(
		issues.map((issue) => [
			issue,
			{
				title: `Child ${String(issue)}`,
				labels,
				closed_ms,
				is_merged: true,
				is_not_planned: false,
			},
		]),
	)

	return { closed, is_whole: true }
}

// An ask that hit a rate limit or a network failure: nothing answered.
const FAILED: ClosedAnswer = { closed: new Map(), is_whole: false }

function row_of(frame: string | undefined, issue: number): string | undefined {
	return frame?.split('\n').find((line) => line.includes(String(issue)))
}

describe('run_board_tick.tick — children that closed', () => {
	// joshuafolkken/kit#4537: absence from the listing alone is no proof it closed.
	it('keeps a child the listing no longer holds unsettled while GitHub has not answered', async () => {
		const { ports, frames } = harness(LOCAL_CLOSED, [PLAN])

		await tick(FRESH_STATE, ports)

		expect(row_of(frames.at(-1), 3439)).not.toContain('🏁')
		expect(frames.at(-1)).toContain(' 0/3 ')
	})

	it('draws each child read closed with its title, time and merge', async () => {
		const { ports, frames, read_closed } = harness(LOCAL_CLOSED, [PLAN])

		read_closed.mockImplementation(async (issues) => merged_closed(issues))
		await tick(FRESH_STATE, ports)

		expect(read_closed).toHaveBeenCalledWith(CHILDREN)

		for (const issue of CHILDREN) {
			expect(row_of(frames.at(-1), issue)).toMatch(
				new RegExp(`✅ ${TIME_PATTERN} ${String(issue)} +Child ${String(issue)} +45′48″`, 'u'),
			)
		}
	})

	it('never reads a child it already read closed again', async () => {
		const { ports, read_closed, clock } = harness(LOCAL_CLOSED, [PLAN, PLAN])

		read_closed.mockImplementation(async (issues) => merged_closed(issues))
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += PLAN_RETRY_MS
		await tick(first, ports)

		expect(read_closed).toHaveBeenCalledOnce()
	})
})

// joshuafolkken/kit#4537: absence from the listing no longer settles a running child, so a running
// child is asked about wherever nothing else would ever settle it.
describe('run_board_tick.tick — running children asked closed', () => {
	// An empty listing counts as a failed plan read, and the kept plan still lists a child that merged.
	it('asks GitHub about a listed running child while the plan read fails', async () => {
		const listed = { ...PLAN, context: { ...PLAN.context, open_numbers: new Set(CHILDREN) } }
		const { ports, read_closed, clock } = harness(LOCAL_CLOSED, [listed, undefined])
		const first = await tick(FRESH_STATE, ports)

		read_closed.mockImplementation(async (issues) => merged_closed(issues))
		clock.now_ms += PLAN_RETRY_MS
		await tick(first, ports)

		expect(read_closed).toHaveBeenCalledOnce()
		expect(read_closed).toHaveBeenCalledWith(CHILDREN)
	})

	// A close before the launch is an earlier life of the issue, so it settles nothing.
	it('asks again about a running child whose kept closed read predates its launch', async () => {
		const { ports, read_closed, clock } = harness(LOCAL_CLOSED, [PLAN, PLAN])
		const earlier = Date.parse(LAUNCHED_AT) - PLAN_RETRY_MS

		read_closed.mockImplementation(async (issues) => merged_closed(issues, [], earlier))
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += PLAN_RETRY_MS
		await tick(first, ports)

		expect(read_closed).toHaveBeenCalledTimes(2)
	})
})

// joshuafolkken/kit#3577: a closed child's labels are read with its title, so its row keeps its kind.
describe('run_board_tick.tick — the release kind of a closed child', () => {
	it('draws a closed child with the release kind its labels place it in', async () => {
		const { ports, frames, read_closed } = harness(LOCAL_CLOSED, [PLAN])

		read_closed.mockImplementation(async (issues) => merged_closed(issues, ['bug']))
		await tick(FRESH_STATE, ports)

		expect(row_of(frames.at(-1), CHILDREN[0] ?? 0)).toMatch(
			new RegExp(
				`✅ ${TIME_PATTERN} ${String(CHILDREN[0])} {4}🐛 Child ${String(CHILDREN[0])}`,
				'u',
			),
		)
	})
})

// joshuafolkken/kit#3438: the board opens with the workspace and stays open between runs, so an ended
// run must stop asking GitHub about a child that never answered closed.
describe('run_board_tick.tick — children of an ended run', () => {
	it('asks again after the retry interval while the run is going', async () => {
		const { ports, read_closed, clock } = harness(LOCAL_CLOSED, [PLAN, PLAN])
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += PLAN_RETRY_MS
		await tick(first, ports)

		expect(read_closed).toHaveBeenCalledTimes(2)
	})

	it('asks once after the run ended and never again', async () => {
		const ended = { ...LOCAL_CLOSED, ended_ms: START }
		const { ports, read_closed, clock } = harness(ended, [PLAN])
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += PLAN_RETRY_MS
		const second = await tick(first, ports)

		clock.now_ms += PLAN_RETRY_MS
		await tick(second, ports)

		expect(read_closed).toHaveBeenCalledOnce()
	})

	it('asks once more after a run asked while going ended', async () => {
		const ended = { ...LOCAL_CLOSED, ended_ms: START + PLAN_RETRY_MS }
		const { ports, read_closed, read_local, clock } = harness(LOCAL_CLOSED, [PLAN, PLAN])
		const first = await tick(FRESH_STATE, ports)

		read_local.mockResolvedValue(ended)
		clock.now_ms += PLAN_RETRY_MS
		const second = await tick(first, ports)

		clock.now_ms += PLAN_RETRY_MS
		await tick(second, ports)

		expect(read_closed).toHaveBeenCalledTimes(2)
	})
})

// joshuafolkken/kit#7900 (ac-a46d0c02): as joshuafolkken/kit#7790 ran — launched, stopped, retried by
// `run:add --retry`, then closed by a person before it ran again — the child left an empty ⏳ lane row.
const RETRIED_CHILD = CHILDREN[0] ?? 0
const RETRIED_AT = '2026-10-08T08:30:00.000Z'
const LOCAL_RETRIED = {
	...LOCAL,
	events: [
		launch(RETRIED_CHILD, 1),
		{ pos: 2, at: RETRIED_AT, kind: 'add', text: `retry #${String(RETRIED_CHILD)}` },
	],
}
const OPEN_ANSWER: ClosedAnswer = { closed: new Map(), is_whole: true }
const WAITING_ROW = new RegExp(`⏳.* ${String(RETRIED_CHILD)} `, 'u')
const CLOSED_ROW = new RegExp(`✅ ${TIME_PATTERN} ${String(RETRIED_CHILD)} `, 'u')

function expect_drawn_closed(frame: string | undefined): void {
	expect(frame).not.toMatch(WAITING_ROW)
	expect(frame).toMatch(CLOSED_ROW)
}

describe('run_board_tick.tick — a child closed while waiting on its retry', () => {
	it('draws it closed, not waiting, while the run is going', async () => {
		const { ports, frames, read_closed } = harness(LOCAL_RETRIED, [PLAN])

		read_closed.mockImplementation(async (issues) => merged_closed(issues))
		await tick(FRESH_STATE, ports)

		expect_drawn_closed(frames.at(-1))
	})

	it('asks again and draws it closed after the run ended', async () => {
		const ended = { ...LOCAL_RETRIED, ended_ms: START }
		const { ports, frames, read_closed, clock } = harness(ended, [PLAN])

		read_closed.mockResolvedValueOnce(OPEN_ANSWER)
		const first = await tick(FRESH_STATE, ports)

		read_closed.mockImplementation(async (issues) => merged_closed(issues))
		clock.now_ms += PLAN_RETRY_MS
		await tick(first, ports)

		expect(read_closed).toHaveBeenCalledTimes(2)
		expect_drawn_closed(frames.at(-1))
	})
})

// A failed read answers the same nothing as a child still open, so it must not count as the ended run's
// one ask: a merged child would otherwise stay drawn 🏁 until the next run.
describe('run_board_tick.tick — an ended run whose read failed', () => {
	it('asks again until one answers whole', async () => {
		const ended = { ...LOCAL_CLOSED, ended_ms: START }
		const { ports, read_closed, clock } = harness(ended, [PLAN])

		read_closed.mockResolvedValueOnce(FAILED)
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += PLAN_RETRY_MS
		const second = await tick(first, ports)

		clock.now_ms += PLAN_RETRY_MS
		await tick(second, ports)

		expect(read_closed).toHaveBeenCalledTimes(2)
	})
})
