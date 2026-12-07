import { stripVTControlCharacters } from 'node:util'
import type { EpicChild } from '#scripts/epic/epic-graph'
import { RUN_LANE_LABEL } from '#scripts/issue/issue-labels'
import { run_board_fit } from '#scripts/run/board/run-board-fit'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { run_board_gather } from '#scripts/run/board/run-board-gather'
import type { BoardPlan } from '#scripts/run/board/run-board-layout'
import { run_event_setup } from '#scripts/run/event/run-event-setup'
import { describe, expect, it } from 'vitest'
import { run_board_tick } from './run-board-tick'

// joshuafolkken/kit#3486: the header is three lines and a blank in every state, the run's own children
// are drawn before the plan is read, a run with a child running never reads as waiting, and a live frame
// is kept within its terminal.

const { LOCAL, harness } = run_board_fixture
const { FRESH_STATE, tick } = run_board_tick
const { LOCAL_READ_MS } = run_board_gather
const CHILD = 3421
const LAUNCH = {
	pos: 1,
	at: '2026-10-08T09:00:00.000Z',
	kind: 'child-launch',
	text: `#${String(CHILD)} a`,
}
const DRAIN = { pos: 2, at: LAUNCH.at, kind: 'drain', text: 'backlog drained' }
const REPO = 'joshuafolkken/kit'
const SHORT = { rows: 15, columns: 80 }
const LANES_WITH_WAIT = 3

// A read that never answers, as a plan read still in flight.
async function never(): Promise<never> {
	return await new Promise(() => undefined)
}

function lines_of(frame = ''): Array<string> {
	return stripVTControlCharacters(frame).trimEnd().split('\n')
}

// A plan of `count` issues none of which has started.
function long_plan(count: number): BoardPlan {
	const children: Array<EpicChild> = Array.from({ length: count }, (_, index) => ({
		number: index + 1,
		repo: REPO,
		state: 'OPEN',
		labels: [],
		blocked_by: [],
	}))

	return {
		waves: { waves: [children], unreached: [] },
		tracked: new Map(),
		context: { repo: REPO, titles: new Map(), open_numbers: undefined },
		labels: new Map(),
	}
}

// The frame a live board draws before its plan read has answered.
async function loading(events: ReadonlyArray<typeof LAUNCH>): Promise<Array<string>> {
	const { ports, frames } = harness({ ...LOCAL, events }, [])

	await tick(FRESH_STATE, { ...ports, read_plan: never }, 'background')

	return lines_of(frames[0])
}

describe('run_board_tick.tick capacity', () => {
	it('draws the local seat wait in the heading and queued row', async () => {
		const plan = long_plan(1)
		for (const child of plan.waves.waves.flat()) child.labels = [RUN_LANE_LABEL]
		const local = {
			...LOCAL,
			lanes: [String(CHILD)],
			events: [LAUNCH, { ...DRAIN, kind: 'setup', text: run_event_setup.STAGE.HANDING_OFF }],
			occupied_count: 1,
			lane_limit: 6,
			free_lanes: 0,
			lane_capacity: { free: 0, bound: 'seats', seated: 9 } as const,
		}
		const { ports, frames } = harness(local, [plan])

		await tick(FRESH_STATE, ports)

		const frame = stripVTControlCharacters(frames.at(-1) ?? '')

		expect(frame).toContain('🧵 seats 9/9')
		expect(frame).toContain('waiting for seats 9/9')
		expect(frame).not.toContain(run_event_setup.STAGE.HANDING_OFF)
		expect(frame.match(/seats 9\/9/gu), frame).toHaveLength(LANES_WITH_WAIT)
	})

	it('refreshes occupied slots and the live limit independently of visible running rows', async () => {
		const local = { ...LOCAL, events: [LAUNCH], occupied_count: 2, lane_limit: 6 }
		const { ports, frames, read_local, clock } = harness(local, [])
		const state = await tick(FRESH_STATE, ports)

		read_local.mockResolvedValue({ ...local, occupied_count: 0, lane_limit: 12 })
		clock.now_ms += LOCAL_READ_MS
		await tick(state, ports)

		expect(frames[0]).toContain('🧵 lanes 2/6')
		expect(frames.at(-1)).toContain('🧵 lanes 0/12')
	})
})

// joshuafolkken/kit#6538: an empty seat's reason follows the local read — a later launch drops the
// refusal and the ledger's open hold is named.
const REFUSAL = {
	pos: 1,
	at: LAUNCH.at,
	kind: 'setup',
	text: 'no child launched #6242: lane:open refused',
}
const HOLD = 'offer:wait:blocked'
const SEATED = { ...LOCAL, events: [REFUSAL], occupied_count: 0, lane_limit: 2 }

describe('run_board_tick.tick empty lane seats', () => {
	it('redraws each seat’s reason from the next local read', async () => {
		const local = SEATED
		const { ports, frames, read_local, clock } = harness(local, [long_plan(0)])
		const state = await tick(FRESH_STATE, ports)

		read_local.mockResolvedValue({
			...local,
			events: [REFUSAL, { ...LAUNCH, pos: 2 }],
			occupied_count: 1,
			launch_hold: HOLD,
		})
		clock.now_ms += LOCAL_READ_MS
		await tick(state, ports)

		expect(frames[0]).toContain('💺 blocked: #6242: lane:open refused')
		expect(frames.at(-1)).not.toContain('blocked: #6242')
		expect(frames.at(-1)).toContain('💺 no issue ready to start — every queued issue is blocked')
	})

	it.each([
		{ name: 'before the plan is read', local: SEATED, plan: never },
		{ name: 'once the run stopped', local: { ...SEATED, is_stranded: true }, plan: undefined },
	])('draws no seat line $name', async ({ local, plan }) => {
		const { ports, frames } = harness(local, [long_plan(0)])

		if (plan === undefined) await tick(FRESH_STATE, ports)
		else await tick(FRESH_STATE, { ...ports, read_plan: plan }, 'background')

		expect(frames.at(-1)).not.toContain('💺')
	})
})

// joshuafolkken/kit#8014: the local read's usage-limit cause reaches the seat line.
describe('run_board_tick.tick an authentication-failure hold on the empty seats', () => {
	it('names the re-login for a usage-limit hold an authentication failure caused', async () => {
		const local = {
			...SEATED,
			events: [],
			launch_hold: 'usage-limit',
			usage_cause: 'auth' as const,
		}
		const { ports, frames } = harness(local, [long_plan(0)])

		await tick(FRESH_STATE, ports)

		expect(frames.at(-1)).toContain('claude auth login')
		expect(frames.at(-1)).not.toContain('usage limit')
	})
})

describe('run_board_tick.tick before the plan is read', () => {
	it('draws three header lines and a blank, the run’s own child, and - for what it does not know', async () => {
		const lines = await loading([LAUNCH])

		expect(lines[0]).toMatch(/^▶ josh-board {5}🎯 --:-- {2}- {2}--′--″ .*🧠/u)
		expect(lines[1]).toMatch(/🕒 \d{2}:\d{2} {2}\+ +(?:\d+′)?\d+″/u)
		expect(lines[2]).toMatch(/🚀 \d{2}:\d{2} {2}\S {10}🔄 1 running$/u)
		expect(lines[3]).toBe('')
		expect(lines[4]).toMatch(/^── 🧵 lanes ─+ ⏰ ─+ ✅ 0\/- {2}🔄 1 {2}💤 0$/u)
		expect(lines[5]).toMatch(new RegExp(String.raw`^ {2}\S {2}🔍 .*${String(CHILD)}       …`, 'u'))
	})

	// The regression: the running count was the plan's, so a board still loading drew a run as waiting.
	it('draws no ⏸ while a child runs, though the stream says the backlog drained', async () => {
		const lines = await loading([LAUNCH, DRAIN])

		expect(lines[0]).not.toMatch(/^⏸/u)
	})

	// joshuafolkken/kit#3689: a waiting run's second line is a working run's — the heartbeat, then the
	// machine. joshuafolkken/kit#3692: no plan is read yet, so no repository is named before them.
	// joshuafolkken/kit#8475: the second line draws no heartbeat — its gap stands in the notice slot.
	it('marks the run ⏸ and draws no wait on the second line when no child runs', async () => {
		const lines = await loading([{ ...DRAIN, pos: 1 }])

		expect(lines[0]).toMatch(/^⏸ josh-board {5}🎯 --:-- {2}- {2}--′--″ .*🧠/u)
		expect(lines[1]).toMatch(/^ {2}- +🕒/u)
		expect(lines[1]).not.toContain('💓')
		expect(lines[2]).toMatch(/🚀 \d{2}:\d{2} +(?:\d+′)?\d+″ {2}🔭 watching/u)
		expect(lines.slice(1, 3).join('\n')).not.toMatch(/[⏸⌛]/u)
	})

	// joshuafolkken/kit#3697: a run whose driver and supervisor are gone was drawn as still waiting.
	it('marks a run nobody is driving ■, not ⏸', async () => {
		const stranded = { ...LOCAL, events: [{ ...DRAIN, pos: 1 }], is_stranded: true }
		const { ports, frames } = harness(stranded, [])

		await tick(FRESH_STATE, { ...ports, read_plan: never }, 'background')

		expect(lines_of(frames[0])[0]).toMatch(/^■ josh-board/u)
	})
})

// joshuafolkken/kit#7672: the version the supervisor recorded in its wake record reaches the header.
describe('run_board_tick.tick kit version', () => {
	it('draws the kit version the local read carries under the board’s name', async () => {
		const { ports, frames } = harness(
			{ ...LOCAL, events: [LAUNCH], kit_version: 'v1.3153.0+3' },
			[],
		)

		await tick(FRESH_STATE, { ...ports, read_plan: never }, 'background')

		expect(lines_of(frames[0])[1]).toMatch(/^ {2}v1\.3153\.0\+3 /u)
	})
})

// joshuafolkken/kit#7770: the measured lane totals the local read carries reach the header's estimate.
describe('run_board_tick.tick lane totals', () => {
	it.each([
		{ lane_totals: [30 * 60_000], is_drawn: true },
		{ lane_totals: undefined, is_drawn: false },
	])(
		'draws the finish time $is_drawn with totals $lane_totals',
		async ({ lane_totals, is_drawn }) => {
			const local = { ...LOCAL, events: [LAUNCH], lane_totals, lane_limit: 2 }
			const { ports, frames } = harness(local, [long_plan(1)])

			await tick(FRESH_STATE, ports)
			const first = lines_of(frames.at(-1))[0] ?? ''

			expect(/🎯 \d{2}:\d{2}/u.test(first)).toBe(is_drawn)
		},
	)
})

// joshuafolkken/kit#3757: the operations the local read carries reach the header's third line.
describe('run_board_tick.tick with a session’s operation', () => {
	it('draws the running child’s newest operation on the third line', async () => {
		const operation = { kind: 'Bash', target: 'pnpm josh gate', at_ms: run_board_fixture.START }
		const operations = {
			lanes: [{ issue: CHILD, operation }],
			owner: undefined,
			judgment: undefined,
		}
		const { ports, frames } = harness({ ...LOCAL, events: [LAUNCH], operations }, [])

		await tick(FRESH_STATE, { ...ports, read_plan: never }, 'background')

		expect(lines_of(frames[0])[2]).toMatch(
			new RegExp(` 0″  🔧 #${String(CHILD)} · Bash pnpm josh gate$`, 'u'),
		)
	})
})

// The regression: a plan taller than the pane pushed the header off the top of the screen.
describe('run_board_tick.tick in a short terminal', () => {
	it('starts the frame with the title line and keeps it within the rows once the plan is read', async () => {
		const { ports, frames } = harness(LOCAL, [long_plan(30)])

		await tick(FRESH_STATE, { ...ports, size: () => SHORT })

		const lines = lines_of(frames[0])
		const rows = lines.reduce((sum, line) => sum + run_board_fit.height_of(line, SHORT.columns), 0)

		expect(lines[0]).toMatch(/josh-board/u)
		expect(rows).toBeLessThanOrEqual(SHORT.rows)
		expect(lines).toContainEqual(expect.stringMatching(/^ {5}more \d+$/u))
	})
})

// joshuafolkken/kit#4045: the lines that say the park's reason — the parked row's alone, the findings
// section not repeating it.
function park_reason_lines(lines: ReadonlyArray<string>): Array<string> {
	return lines.filter((line) => line.includes('waiting on #7'))
}

// joshuafolkken/kit#3531: a parked child is named by the plan's title once the plan is read.
describe('run_board_tick.tick park titles', () => {
	const PARK = { pos: 1, at: LAUNCH.at, kind: 'park', text: '#1 waiting on #7' }

	it('draws the reason on the parked row alone before the plan is read', async () => {
		const lines = await loading([PARK])

		expect(park_reason_lines(lines)).toStrictEqual([
			expect.stringMatching(/💤 +1 .* {2}waiting on #7 🎯 —$/u),
		])
	})

	it('draws the reason after the plan’s title once the plan is read, and only there', async () => {
		const { ports, frames } = harness({ ...LOCAL, events: [PARK] }, [
			run_board_fixture.plan_titled('Lead the lanes'),
		])

		await tick(FRESH_STATE, ports)

		const lines = lines_of(frames.at(-1))

		expect(park_reason_lines(lines)).toStrictEqual([
			expect.stringMatching(/💤 +1 {7}Lead the lanes {2,}waiting on #7 🎯 —$/u),
		])
	})
})
