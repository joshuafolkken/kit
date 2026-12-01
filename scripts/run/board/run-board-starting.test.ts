import { git_directory } from '#scripts/discovery/git-directory'
import type { ProcessRow, TableRead } from '#scripts/lane/lane-process-table'
import { run_event_kind } from '#scripts/run/event/run-event-kind'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_tail } from '#scripts/run/event/run-event-tail'
import { run_handoff_opening } from '#scripts/run/handoff/run-handoff-opening'
import { run_hold, type HoldRead } from '#scripts/run/hold/run-hold'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BoardHeader } from './run-board-header'
import { run_board_layout, type BoardLayout } from './run-board-layout'
import { run_board_read } from './run-board-read'
import { run_board_read_fixture } from './run-board-read-fixture'
import { run_board_records } from './run-board-records'
import { run_board_render_fixture } from './run-board-render-fixture'
import { run_board_root_layout } from './run-board-root-layout'
import { run_board_single } from './run-board-single'
import type { BoardSpan } from './run-board-span'
import { run_board_status } from './run-board-status'
import { run_board_wire_fixture } from './run-board-wire-fixture'
import { run_board_wire_keyed, type WireLists } from './run-board-wire-keyed'
import { run_board_wire_rows } from './run-board-wire-rows'

// joshuafolkken/kit#9263: a handed-off run had no row until it claimed its lane. Its lane's record is
// open and its hold free meanwhile, so the row is read from its living process.

const { arrange } = run_board_read_fixture
const { MINUTE, NOW, header, lines_of } = run_board_render_fixture
const { crossed } = run_board_wire_fixture
const ISSUE = 9263
const FULLRUN = 'fullrun'
const STARTING = '🚀'
const LAUNCHED = '🔍'
const LEGEND = '🚀 starting'
const LANE_GIT_DIRECTORY = '/repo/.git/worktrees/9263'
const PS_START = 'Tue Dec  1 09:00:00 2026'
const STARTED_AT = '2026-12-01T09:00:00.000Z'
const STARTED_MS = Date.parse(STARTED_AT)
const FREE: HoldRead = { kind: 'free' }
const HELD = {
	kind: 'held',
	hold: {
		issue: String(ISSUE),
		taken_at: STARTED_AT,
		pid: 1,
		is_fullrun: true,
		is_single_in_lane: true,
	},
} satisfies HoldRead
const WORKER: ProcessRow = {
	pid: 500,
	parent: 1,
	time: '0:01.50',
	rss_kb: 100,
	stat: 'S',
	start: PS_START,
	command: String.raw`claude -p fullrun #${ISSUE}\012\012${run_handoff_opening.OPENING}`,
}

const read_lane_hold = vi.fn<() => HoldRead>()

beforeEach(() => {
	read_lane_hold.mockReset().mockReturnValue(FREE)
	arrange({ kind: 'none' }, undefined)
	vi.mocked(run_event_tail.read_events).mockReturnValue([])
	vi.mocked(run_board_records.read_records).mockReturnValue([
		{ issue: String(ISSUE), state: 'open', changed_at: STARTED_AT, changed_by: 'run:handoff' },
	])
	vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(LANE_GIT_DIRECTORY)
	vi.spyOn(git_directory, 'resolve_git_directory').mockReturnValue('/repo/.git')
	vi.mocked(run_hold.read_hold).mockImplementation((path) =>
		path === run_hold.hold_path(LANE_GIT_DIRECTORY) ? read_lane_hold() : FREE,
	)
})

afterEach(() => vi.restoreAllMocks())

async function spans(
	table: TableRead | undefined = async () => [WORKER],
): Promise<ReadonlyArray<BoardSpan> | undefined> {
	return await run_board_single.spans_here(false, table)
}

describe('run_board_single.spans_here — a run that has not claimed its lane', () => {
	it('reads one starting run, open from its process’s start', async () => {
		expect(await spans()).toStrictEqual([
			{
				invocation: `${FULLRUN} #${String(ISSUE)}`,
				started_ms: STARTED_MS,
				ended_ms: undefined,
				is_starting: true,
			},
		])
	})

	it('hands the board its starting issue and its name', async () => {
		const local = await run_board_read.read_local(async () => [WORKER])

		expect(local).toMatchObject({ starting_single: ISSUE, run_name: FULLRUN })
	})
})

describe('run_board_single.spans_here — no starting run', () => {
	it.each<[string, TableRead | undefined]>([
		['its worker is gone', async () => []],
		['the processes are unread', async () => undefined],
	])('reads none where %s', async (_name, table) => {
		expect(await spans(table)).toBeUndefined()
	})

	it.each<HoldRead>([{ kind: 'stale', hold: HELD.hold }, { kind: 'unreadable' }])(
		'reads none where its hold is $kind',
		async (hold) => {
			read_lane_hold.mockReturnValue(hold)

			expect(await spans()).toBeUndefined()
		},
	)

	it('reads none without a process table', async () => {
		expect(await run_board_single.spans_here(false)).toBeUndefined()
	})

	it('reads none after the run’s own event, its hold released', async () => {
		const event: RunEvent = {
			pos: 1,
			at: STARTED_AT,
			kind: run_event_kind.EVENT_KIND.MERGE,
			text: `#${String(ISSUE)} merged`,
		}

		vi.mocked(run_event_tail.read_events).mockReturnValue([event])

		expect(await spans()).toBeUndefined()
	})
})

describe('run_board_single.spans_here — a claimed lane', () => {
	it('reads one normal run and does not wait on the processes', async () => {
		read_lane_hold.mockReturnValue(HELD)
		const table = vi.fn<TableRead>(async () => [WORKER])
		const read = await spans(table)

		expect(read).toHaveLength(1)
		expect(read?.[0]?.is_starting).toBeUndefined()
		expect(table).not.toHaveBeenCalled()
	})

	it('reads one normal run where the claim lands while the processes are read', async () => {
		const read = await spans(async () => {
			read_lane_hold.mockReturnValue(HELD)

			return [WORKER]
		})

		expect(read).toHaveLength(1)
		expect(read?.[0]?.is_starting).toBeUndefined()
	})
})

const SPAN: BoardSpan = {
	invocation: `${FULLRUN} #${String(ISSUE)}`,
	started_ms: NOW - 2 * MINUTE,
	ended_ms: undefined,
}
const LANES = { own: new Map(), earlier: new Map(), unknown: [] }
const READ = { titles: new Map(), labels: new Map() }

// The board's own single run, its row read from the launch event the board gives every single run.
function frame_of(span: BoardSpan): BoardLayout {
	const statuses = run_board_status.statuses_of(run_board_single.events_of(span, []), LANES)
	const local = { lane_states: LANES, starting_single: run_board_single.starting_of(span) }

	return run_board_root_layout.layout_of(
		run_board_layout.local_layout_of(statuses, { read: READ }),
		local,
		READ,
	)
}

// The same run as a row beside a carried run.
function beside_of(span: BoardSpan): BoardLayout {
	const root = run_board_single.root_of(span, [])
	const local = { lane_states: LANES, singles: root === undefined ? [] : [root] }

	return run_board_root_layout.layout_of(run_board_layout.EMPTY_LAYOUT, local, READ)
}

const FRAME: Partial<BoardHeader> = { run_name: FULLRUN, started_ms: SPAN.started_ms }

function drawn(layout: BoardLayout, extra: Partial<BoardHeader>): Array<string> {
	return lines_of(header({ layout, ...extra }))
}

function row_line(lines: ReadonlyArray<string>): string | undefined {
	return lines.find((line) => line.includes(String(ISSUE)) && line.includes('2′00″'))
}

describe.each([
	{ place: 'as the frame', layout_of: frame_of, extra: FRAME },
	{ place: 'beside a carried run', layout_of: beside_of, extra: {} },
])('run:board — a starting run $place', ({ layout_of, extra }) => {
	it('leads its row with 🚀 beside its elapsed time, and names 🚀 in the legend', () => {
		const lines = drawn(layout_of({ ...SPAN, is_starting: true }), extra)

		expect(row_line(lines)).toContain(STARTING)
		expect(row_line(lines)).not.toContain(LAUNCHED)
		expect(lines.join('\n')).toContain(LEGEND)
	})

	it('crosses to the Web board as the same lines', () => {
		const layout = layout_of({ ...SPAN, is_starting: true })
		const lists = crossed(run_board_wire_keyed.lists_of(run_board_wire_rows.trimmed(layout)))
		const back = run_board_wire_keyed.layout_of(lists as WireLists)
		const restored = back === undefined ? back : run_board_wire_rows.restored(back)

		expect(lines_of(header({ layout: restored, ...extra }))).toStrictEqual(drawn(layout, extra))
	})

	// The header marks its start time with 🚀 in every state, so the row and the legend are read.
	it('leads its row with its phase, not 🚀, once the run has claimed its lane', () => {
		const lines = drawn(layout_of(SPAN), extra)

		expect(row_line(lines)).toContain(LAUNCHED)
		expect(row_line(lines)).not.toContain(STARTING)
		expect(lines.join('\n')).not.toContain(LEGEND)
	})
})
