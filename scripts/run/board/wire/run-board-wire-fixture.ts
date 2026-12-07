import type { EpicChild } from '#scripts/epic/epic-graph'
import { issue_body_keys } from '#scripts/issue/issue-body-keys'
import type { TerminalSize } from '#scripts/run/board/run-board-fit'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import {
	run_board_gather_thread,
	type GatherPost,
} from '#scripts/run/board/run-board-gather-thread'
import type { BoardPlan } from '#scripts/run/board/run-board-layout'
import type { BoardLayout, BoardRow } from '#scripts/run/board/run-board-layout-types'
import type { LocalRead } from '#scripts/run/board/run-board-read'
import type { BoardGather, BoardPorts, BoardState } from '#scripts/run/board/run-board-state'
import { run_board_tick } from '#scripts/run/board/tick/run-board-tick'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { run_board_wire_diff } from './run-board-wire-diff'

// What the wire suites (`run-board-wire*.test.ts`, joshuafolkken/kit#9182) share: a round the real
// worker round assembles over a run with a launch, a park, a usage limit holding launches, a child
// waiting a day on its start time and the throughput rows — so a projection carries every part a
// frame draws.

const { FIRST_ROUND, IDLE_ROW, LOCAL, START, harness, round_ports } = run_board_fixture
const ISSUE = 4067
const OTHER = 4068
const SINGLE_ISSUE = 4100
const REPO = 'joshuafolkken/kit'
const HOUR_MS = 3_600_000
const HOURS_AHEAD = 26
const USAGE_RESET_HOURS = 5
const LAUNCHED_HOURS_AGO = 3
const PARKED_HOURS_AGO = 2
const WEEK_DONE = 3
// The worker rounds a frame takes to be assembled and posted.
const ROUNDS = 3
// The turns of the event loop a round's reads settle in.
const SETTLE_TURNS = 20
const LAUNCH_KIND = 'child-launch'
const LAUNCH_POS = 1
const PARK_POS = LAUNCH_POS + 1
// A screen wide and tall enough for every section the rich run draws.
const SCREEN: TerminalSize = { columns: 140, rows: 60 }
const FUTURE = new Date(START + HOURS_AHEAD * HOUR_MS).toISOString()

function event_of(pos: number, hours_ago: number, kind: string, text: string): RunEvent {
	return { pos, at: new Date(START - hours_ago * HOUR_MS).toISOString(), kind, text }
}

const RICH: LocalRead = {
	...LOCAL,
	events: [
		event_of(LAUNCH_POS, LAUNCHED_HOURS_AGO, LAUNCH_KIND, `#${String(ISSUE)} launched`),
		event_of(PARK_POS, PARKED_HOURS_AGO, 'park', `#${String(ISSUE)} parked (needs-decision)`),
	],
	usage_reset_ms: START + USAGE_RESET_HOURS * HOUR_MS,
	usage_cause: undefined,
	throughput: [IDLE_ROW, { ...IDLE_ROW, label: '7d', done: WEEK_DONE, active_ms: HOUR_MS }],
}

function child_of(number: number, body: string): EpicChild {
	return {
		number,
		repo: REPO,
		state: 'OPEN',
		labels: ['auto-ok', 'run:lane'],
		blocked_by: [],
		body,
	}
}

// One child released to wait on a start time a day away, one plain waiting child the usage limit holds.
function rich_plan(): BoardPlan {
	const background = issue_body_keys.heading('background')
	const waiting = child_of(
		ISSUE,
		`${background}\n\n${issue_body_keys.prefix('not_before')} ${FUTURE}\n`,
	)
	const held = child_of(OTHER, `${background}\n`)
	const titles = new Map([
		[ISSUE, 'Measure the gate unit leg'],
		[OTHER, 'Another'],
	])

	return {
		waves: { waves: [[held]], unreached: [waiting] },
		tracked: new Map(),
		context: { repo: REPO, titles, open_numbers: new Set([ISSUE, OTHER]) },
		labels: new Map([
			[ISSUE, held.labels],
			[OTHER, held.labels],
		]),
	}
}

async function settle(): Promise<void> {
	for (let turn = 0; turn < SETTLE_TURNS; turn += 1) {
		// eslint-disable-next-line no-await-in-loop -- each turn lets the reads the last one queued run
		await new Promise((resolve) => setImmediate(resolve))
	}
}

function round_of(post: GatherPost): BoardGather {
	return { ...post.read, data: post.data, display: post.display }
}

// The rounds the real worker posts over `local`, each one a board draws.
async function worker_rounds(local: LocalRead = RICH): Promise<Array<BoardGather>> {
	const board = harness(
		local,
		Array.from({ length: ROUNDS }, () => rich_plan()),
	)
	const posts: Array<GatherPost> = []
	let state = FIRST_ROUND

	for (let round = 0; round < ROUNDS; round += 1) {
		// eslint-disable-next-line no-await-in-loop -- each round folds the state the last one left
		state = await run_board_gather_thread.gather_round(state, round_ports(board), (post) => {
			if ('read' in post) posts.push(post)
		})
		// eslint-disable-next-line no-await-in-loop -- the round's reads settle before the next round
		await settle()
	}

	return posts.map((post) => round_of(post))
}

// The last round the worker posted with a frame.
async function framed_round(local: LocalRead = RICH): Promise<BoardGather> {
	const rounds = await worker_rounds(local)
	const framed = rounds.findLast((round) => round.display !== undefined)

	if (framed === undefined) throw new Error('the worker posted no frame')

	return framed
}

// A mask that leaves every text as it is.
function bare(text: string): string {
	return text
}

// The last frame one redraw by `tick` writes from `round`, at the fixture's moment, over `ports` — a
// screen wide and tall enough for every section unless they say another.
async function frame_of(
	round: BoardGather,
	tick: (state: BoardState, ports: BoardPorts) => Promise<BoardState>,
	ports: Partial<BoardPorts> = {},
): Promise<string> {
	const board = harness(RICH, [])

	await tick(run_board_tick.FRESH_STATE, {
		...board.ports,
		size: () => SCREEN,
		...ports,
		gather: async () => round,
	})

	return board.frames.at(-1) ?? ''
}

// The rich run beside a single run in the root checkout, drawn above its lanes.
const WITH_SINGLE: LocalRead = {
	...RICH,
	singles: [
		{
			command: 'fullrun',
			issue: SINGLE_ISSUE,
			events: [
				event_of(LAUNCH_POS, LAUNCHED_HOURS_AGO, LAUNCH_KIND, `#${String(SINGLE_ISSUE)} launched`),
			],
		},
	],
}

const EPIC = 6
const SINGLE_ROW = 9

function row_of(number: number, extra: Partial<BoardRow> = {}): BoardRow {
	return {
		number,
		title: `Issue ${String(number)}`,
		kind: undefined,
		state: 'running',
		status: { state: 'running', started_ms: 1 },
		waits: [],
		...extra,
	}
}

// Rows of each shape a row crosses in: plain, waiting on a blocker, with no status, and with a status
// state other than its own.
const ROWS: ReadonlyArray<BoardRow> = [
	row_of(LAUNCH_POS),
	row_of(PARK_POS, { waits: ['#9'] }),
	row_of(ROUNDS, { state: 'waiting', status: undefined }),
	row_of(USAGE_RESET_HOURS, { state: 'human', status: { state: 'parked', started_ms: PARK_POS } }),
]
// A layout with every list a layout holds.
const LAYOUT: BoardLayout = {
	active: ROWS,
	queued: [
		{ kind: 'row', row: row_of(SINGLE_ROW - 1) },
		{ kind: 'epic', epic: EPIC, title: 'Epic', rows: [...ROWS] },
	],
	people: [row_of(EPIC + 1, { state: 'human' })],
	unreached: ROWS,
	blockers: [row_of(SINGLE_ROW + 1)],
	earlier: ROWS,
	singles: [{ name: 'fullrun', row: row_of(SINGLE_ROW) }],
}

// The value as it crosses the wire, its undefined fields left out.
function crossed(value: unknown): unknown {
	return structuredClone(run_board_wire_diff.plain(value))
}

const run_board_wire_fixture = {
	LAYOUT,
	RICH,
	ROWS,
	WITH_SINGLE,
	bare,
	crossed,
	frame_of,
	framed_round,
	row_of,
	worker_rounds,
}

export { run_board_wire_fixture }
