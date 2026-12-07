import { stripVTControlCharacters } from 'node:util'
import type { NamedPlan } from '#scripts/backlog/backlog-plan'
import type { EpicChild } from '#scripts/epic/epic-graph'
import type { MachineSample } from '#scripts/gate/machine-capacity'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { run_board_gather } from '#scripts/run/board/run-board-gather'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { BoardPlan } from '#scripts/run/board/run-board-layout'
import type { BoardPorts, BoardState } from '#scripts/run/board/run-board-state'
import type { ThroughputRow } from '#scripts/run/board/run-board-throughput'
import { describe, expect, it } from 'vitest'
import { run_board_tick } from './run-board-tick'

// joshuafolkken/kit#3430: what one redraw reads, and what it draws when a plan read fails or no run has
// started. joshuafolkken/kit#3444: three speeds — a redraw every call, the local reads every few seconds,
// the plan no more often than the retry interval.

const { LOCAL, START, WORDS, harness, plan_titled } = run_board_fixture
const { FRESH_STATE, PLAN_RETRY_MS, REDRAW_MS, tick } = run_board_tick
const { LOCAL_READ_MS, MACHINE_SAMPLE_MS } = run_board_gather
const SLOW_READ_MS = 2 * MACHINE_SAMPLE_MS
const SWAPPED_MB = 3
const { spinner_of } = run_board_labels

function swapped(swapped_mb: number): MachineSample {
	return {
		cpu: { busy: 0, total: 0 },
		memory: { available_mb: 0, swapped_mb, pressure_level: undefined },
		total_mb: 1,
	}
}

describe('run_board_tick.tick speeds', () => {
	it('redraws on every call while reading the stream only once per local interval', async () => {
		const { ports, frames, read_local, clock } = harness(LOCAL, [plan_titled('a')])
		let state = await tick(FRESH_STATE, ports)

		for (let index = 1; index < LOCAL_READ_MS / REDRAW_MS; index += 1) {
			clock.now_ms += REDRAW_MS
			// eslint-disable-next-line no-await-in-loop -- each redraw folds the state the last one left
			state = await tick(state, ports)
		}

		expect(frames).toHaveLength(LOCAL_READ_MS / REDRAW_MS)
		expect(read_local).toHaveBeenCalledOnce()
		clock.now_ms += REDRAW_MS
		await tick(state, ports)
		expect(read_local).toHaveBeenCalledTimes(2)
	})

	it('moves the elapsed time between local reads', async () => {
		const { ports, frames, clock } = harness(LOCAL, [plan_titled('a')])
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += MACHINE_SAMPLE_MS
		await tick(first, ports)

		// joshuafolkken/kit#8478: the run's age after `+`, padded to its column.
		expect(stripVTControlCharacters(frames[0] ?? '')).toMatch(/\+ +0″/u)
		expect(stripVTControlCharacters(frames[1] ?? '')).toMatch(/\+ +1″/u)
	})

	it('reads the plan at most once per retry interval while redrawing every tick', async () => {
		const { ports, read_plan, clock } = harness(LOCAL, [plan_titled('a'), plan_titled('b')])
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += PLAN_RETRY_MS - 1
		const second = await tick(first, ports)

		expect(read_plan).toHaveBeenCalledOnce()
		clock.now_ms += 1
		await tick(second, ports)
		expect(read_plan).toHaveBeenCalledTimes(2)
	})
})

// One redraw `ms` after the clock stands.
async function tick_after(
	state: BoardState,
	later: { ports: BoardPorts; clock: { now_ms: number }; ms: number },
): Promise<BoardState> {
	later.clock.now_ms += later.ms

	return await tick(state, later.ports)
}

// joshuafolkken/kit#3450: a gauge that needs two samples is drawn from the second on.
// joshuafolkken/kit#3452: the machine is sampled once a second however often the board redraws;
// joshuafolkken/kit#3495: which is once a second.
describe('run_board_tick.tick machine', () => {
	it('samples the machine once a second while redrawing on every call', async () => {
		const { ports, frames, read_machine, clock } = harness(LOCAL, [plan_titled('a')])
		const later = { ports, clock, ms: MACHINE_SAMPLE_MS / 2 }

		await tick_after(await tick_after(await tick(FRESH_STATE, ports), later), later)

		expect([REDRAW_MS, MACHINE_SAMPLE_MS, LOCAL_READ_MS]).toStrictEqual([1000, 1000, 5000])
		expect(frames).toHaveLength(3)
		expect(read_machine).toHaveBeenCalledTimes(2)
	})

	it('draws the swap rate only once a previous sample exists', async () => {
		const { ports, frames, clock } = harness(LOCAL, [plan_titled('a')])
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += MACHINE_SAMPLE_MS
		await tick(first, ports)

		// joshuafolkken/kit#8478: the machine ends the first line, after what is left.
		const [first_machine, second_machine] = frames.map(
			(frame) => stripVTControlCharacters(frame).split('\n', 1)[0] ?? '',
		)

		expect(first_machine).toMatch(/″ {2}🧠 /u)
		expect(first_machine).not.toContain('💾')
		expect(second_machine).toContain('💾')
	})

	it('times a sample when it is taken, so a slow lane read does not skew the swap rate', async () => {
		const { ports, frames, read_local, read_machine, clock } = harness(LOCAL, [plan_titled('a')])

		read_local.mockImplementationOnce(async () => {
			clock.now_ms += SLOW_READ_MS

			return LOCAL
		})
		read_machine.mockResolvedValueOnce(swapped(0)).mockResolvedValueOnce(swapped(SWAPPED_MB))
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += MACHINE_SAMPLE_MS
		await tick(first, ports)

		expect(frames.at(-1)).toContain(`${SWAPPED_MB.toFixed(1)}M/s`)
	})
})

describe('run_board_tick.tick reads', () => {
	// joshuafolkken/kit#8475: the warning stands in the notice slot, stale since the plan last landed.
	it('keeps the previous plan and warns when a read failed', async () => {
		const { ports, frames, clock } = harness(LOCAL, [plan_titled('kept'), undefined])
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += PLAN_RETRY_MS
		const second = await tick(first, ports)

		expect(second.plan?.context.titles.get(1)).toBe('kept')
		expect(second.fetched_ms).toBe(START)
		expect(stripVTControlCharacters(frames.at(-1) ?? '')).toMatch(/❗ stale \S+ · retrying/u)
	})

	it('draws no run and reads nothing from GitHub when no run has started', async () => {
		const { ports, frames, read_plan } = harness(undefined, [plan_titled('a')])
		const state = await tick(FRESH_STATE, ports)

		expect(state.local).toBeUndefined()
		expect(read_plan).not.toHaveBeenCalled()
		expect(frames.at(-1)).toContain(`■ josh-board  ${WORDS.no_run}`)
	})

	// joshuafolkken/kit#8604: the no-run line names the board after the screen's theme.
	it('names the board after the screen’s theme when no run has started', async () => {
		const { ports, frames } = harness(undefined, [plan_titled('a')])

		await tick(FRESH_STATE, { ...ports, theme: 'trace' })

		expect(stripVTControlCharacters(frames.at(-1) ?? '')).toMatch(/■ josh-trace/iu)
	})
})

// joshuafolkken/kit#3439: an ended run stays on screen with its plan held, and the next run starts clean.
const END = START + 60 * 60 * 1000

describe('run_board_tick.tick — an ended run', () => {
	it('draws the ended run as ended and holds its plan once it has read', async () => {
		const { ports, frames, read_plan, clock } = harness({ ...LOCAL, ended_ms: END }, [
			plan_titled('a'),
		])
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += PLAN_RETRY_MS
		await tick(first, ports)

		expect(read_plan).toHaveBeenCalledOnce()
		// joshuafolkken/kit#8478: an ended run draws its mark and nothing left.
		expect(stripVTControlCharacters(frames.at(-1) ?? '')).toMatch(/^■ josh-board .+ -\s+0″/u)
	})

	it('drops the ended run’s plan and baseline the moment the next run begins', async () => {
		const ended = harness({ ...LOCAL, ended_ms: END }, [plan_titled('old')])
		const held = await tick(FRESH_STATE, ended.ports)
		const next = harness({ ...LOCAL, started_ms: END + 1 }, [undefined])

		next.clock.now_ms += LOCAL_READ_MS
		const state = await tick(held, next.ports)

		expect(next.read_plan).toHaveBeenCalledOnce()
		expect(state.plan).toBeUndefined()
		expect(state.baseline_total).toBeUndefined()
		expect(state.run_started_ms).toBe(END + 1)
	})
})

// joshuafolkken/kit#3442: the plan is the run's own scope, a lane outside it is not the run's child, and
// a child the plan's listing no longer holds is not left running.
const SINGLE = 3441
const STALE_LANE = '3347'
const ONLY_SINGLE: NamedPlan = { issues: [SINGLE], only: true }
const LAUNCH = { pos: 1, at: '2026-10-08T08:00:00.000Z', kind: 'child-launch', text: '#3441 x' }
const LAUNCHED = { ...LOCAL, scope: ONLY_SINGLE, events: [LAUNCH] }

function single_plan(open: ReadonlyArray<number>): BoardPlan {
	const child: EpicChild = { number: SINGLE, repo: 'r', state: 'OPEN', labels: [], blocked_by: [] }

	return {
		waves: { waves: [[child]], unreached: [] },
		tracked: new Map(),
		context: { repo: 'r', titles: new Map(), open_numbers: new Set(open) },
		labels: new Map(),
	}
}

describe('run_board_tick.tick — the run’s own scope', () => {
	it('reads the carry’s scope and counts only its one issue, not a stale lane', async () => {
		const local = { ...LOCAL, scope: ONLY_SINGLE, lanes: [STALE_LANE, String(SINGLE)] }
		const { ports, frames, read_plan } = harness(local, [single_plan([SINGLE])])

		await tick(FRESH_STATE, ports)

		expect(read_plan).toHaveBeenCalledWith(ONLY_SINGLE)
		expect(frames.at(-1)).toContain(' 0/1 ')
		expect(frames.at(-1)).not.toContain(STALE_LANE)
	})

	// joshuafolkken/kit#4537: a listing that came back short is no proof the child closed.
	it('keeps a launched child the open listing no longer holds uncounted until it is read closed', async () => {
		const { ports, frames } = harness(LAUNCHED, [single_plan([])])

		await tick(FRESH_STATE, ports)

		expect(frames.at(-1)).toContain(' 0/1 ')
	})
})

// joshuafolkken/kit#5710: the 📈 throughput rows the local read derived are drawn on the frame.
const THROUGHPUT = '📈 throughput'

describe('run_board_tick.tick throughput', () => {
	it('draws the throughput rows the local read handed it, and no section without them', async () => {
		const row: ThroughputRow = {
			label: '24h',
			cells: [],
			active_ms: 0,
			done: 0,
			per_hour: undefined,
			peak: undefined,
			now: undefined,
		}
		const read = harness({ ...LOCAL, throughput: [row] }, [plan_titled('a')])
		const none = harness(LOCAL, [plan_titled('a')])

		await tick(FRESH_STATE, read.ports)
		await tick(FRESH_STATE, none.ports)

		expect(read.frames.at(-1)).toContain(THROUGHPUT)
		expect(none.frames.at(-1)).not.toContain(THROUGHPUT)
	})
})

// joshuafolkken/kit#3452: the spinner turns by the clock on a terminal, and stands still elsewhere.
describe('run_board_tick.tick spinner', () => {
	it('advances the spinner frame on each redraw of a running run', async () => {
		const { ports, frames, clock } = harness(LAUNCHED, [single_plan([SINGLE])])
		const first = await tick(FRESH_STATE, ports)

		clock.now_ms += REDRAW_MS
		await tick(first, ports)

		// joshuafolkken/kit#3767: the header's spinner turns on its third line, the mark standing still.
		const nows = frames.map((frame) => stripVTControlCharacters(frame).split('\n', 3)[2] ?? '')

		// joshuafolkken/kit#8478: in the signs' column, after the start's clock.
		const at = String.raw`^ +\S+ +🚀 \d{2}:\d{2} {2}`

		expect(nows[0]).toMatch(new RegExp(`${at}${spinner_of(START)} `, 'u'))
		expect(nows[1]).toMatch(new RegExp(`${at}${spinner_of(START + REDRAW_MS)} `, 'u'))
		expect(nows[0]).not.toBe(nows[1])
	})

	// joshuafolkken/kit#3495: the frame keeps where it drew its spinners, for the turns between redraws.
	it('keeps the spots of a running run’s spinners, and none where the output is not a terminal', async () => {
		const { ports, frames } = harness(LAUNCHED, [single_plan([SINGLE])])
		const live = await tick(FRESH_STATE, ports)
		const plain = await tick(FRESH_STATE, { ...ports, is_tty: false })
		const turning = stripVTControlCharacters(frames[0] ?? '')
			.split('\n')
			.map((line, index): [number, number] => [index + 1, line.indexOf(spinner_of(START)) + 1])
			.filter(([, column]) => column > 0)

		expect(turning).toHaveLength(2)
		expect(live.spots.map(({ row, column }) => [row, column])).toStrictEqual(turning)
		expect(plain.spots).toHaveLength(0)
	})

	it('draws ▶ and a still phase icon where the output is not a terminal', async () => {
		const { ports, frames } = harness(LAUNCHED, [single_plan([SINGLE])])

		await tick(FRESH_STATE, { ...ports, is_tty: false })

		const frame = stripVTControlCharacters(frames.at(-1) ?? '')

		expect(frame).toMatch(/^▶ josh-board/u)
		expect(frame).toMatch(new RegExp(String.raw`\n {5}🔍 .*${String(SINGLE)}`, 'u'))
	})
})
