import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { expect, it } from 'vitest'
import { backlog_budget } from './backlog-budget'
import { backlog_drive, type DriveState, type LoopPorts, type OfferRead } from './backlog-drive'
import { backlog_drive_restore } from './backlog-drive-restore'

const START = '2026-09-24T00:00:00.000Z'
const START_MS = Date.parse(START)
const POLL_MS = 5000
const OFFER_MS = backlog_budget.OFFER_INTERVAL_MS
const FIRST = '1'
const SECOND = '2'
const THIRD = '3'
const REPORT_END = 'report and end'
const REPORT_STOP = 'report and stop'
const NO_WINDOW = {
	poll_ms: POLL_MS,
	offer_ms: OFFER_MS,
	idle_offer_ms: backlog_budget.IDLE_OFFER_INTERVAL_MS,
	check_ms: backlog_budget.LISTING_CHECK_INTERVAL_MS,
	window_ms: undefined,
}
const FREE_LANES = 6

interface World {
	backlog: Array<string>
	parked: ReadonlySet<string>
	merged: number
	max: number | undefined
	clock: number
	calls: Array<string>
}

function world(backlog: ReadonlyArray<string>, parked: ReadonlyArray<string> = []): World {
	return {
		backlog: [...backlog],
		parked: new Set(parked),
		merged: 0,
		max: undefined,
		clock: START_MS,
		calls: [],
	}
}

function offer(world_state: World, state: DriveState): OfferRead {
	const available = world_state.backlog.filter((issue) => !state.in_flight.includes(issue))
	const answer = available.length > 0 ? 'candidates' : 'exhausted'
	const input = {
		answer,
		merged: world_state.merged,
		running: state.in_flight.length,
		started_at_ms: START_MS,
		active_at_ms: Date.parse(state.active),
		now_ms: world_state.clock,
		max_issues: world_state.max,
		idle_budget_ms: undefined,
	} as const
	const decision = backlog_budget.decide(input)

	return {
		verdict: decision.verdict,
		issues: available.slice(0, 1),
		retries: 0,
		reason: decision.reason,
		is_finish: backlog_budget.is_finish(input),
	}
}

function merge(world_state: World, issue: string): Awaited<ReturnType<LoopPorts['merge']>> {
	world_state.calls.push(`merge ${issue}`)
	world_state.backlog = world_state.backlog.filter((item) => item !== issue)
	const is_parked = world_state.parked.has(issue)

	if (!is_parked) world_state.merged += 1

	return { token: 'none', is_offer: true, outcome: is_parked ? 'parked' : 'merged' }
}

// The run's own records and parks: nothing added, raised, named, listed, yielded or parked.
const NO_RECORD: Pick<
	LoopPorts,
	| 'begin_tick'
	| 'added_since'
	| 'raised_since'
	| 'named_left'
	| 'listing_changed'
	| 'yields'
	| 'park'
	| 'stall'
> = {
	begin_tick: async () => undefined,
	added_since: async () => false,
	raised_since: async () => false,
	named_left: async () => false,
	listing_changed: async () => false,
	yields: async () => [],
	park: async () => undefined,
	stall: async () => undefined,
}

function ports(world_state: World): LoopPorts {
	return {
		...NO_RECORD,
		is_finished: () => true,
		adoptable: async () => [],
		merge: async (issue) => merge(world_state, issue),
		offer: async (state) => offer(world_state, state),
		launch: async (issue) => {
			world_state.calls.push(`launch ${issue}`)

			return 'launched'
		},
		free_lanes: async () => FREE_LANES,
		limit_room: async () => FREE_LANES,
		has_lane: async () => false,
		judgement_owed: async () => 0,
		memory_held: async () => false,
		usage_limited: async () => false,
		sync_held: async () => false,
		hold: async () => undefined,
		idle: async () => undefined,
		parks: async () => undefined,
		shortfall: async () => undefined,
		paused: async () => undefined,
		retrospective: async () => true,
		now: () => new Date(world_state.clock),
		sleep: async (milliseconds) => {
			world_state.clock += milliseconds
		},
		on_state: () => undefined,
		finish: async (end) => {
			world_state.calls.push(end.is_finish === true ? REPORT_END : REPORT_STOP)
		},
	}
}

function initial(in_flight: ReadonlyArray<string> = []): DriveState {
	return backlog_drive.initial_state(in_flight, START)
}

function event(pos: number, kind: string, text: string): RunEvent {
	return { pos, kind, text, at: START }
}

it('dispatches and merges every child, then reports and ends', async () => {
	const fixture = world([FIRST, SECOND])
	const end = await backlog_drive.run_loop(initial(), NO_WINDOW, ports(fixture))

	expect(end.reason).toBe('stop')
	expect(fixture.calls).toStrictEqual([
		`launch ${FIRST}`,
		`merge ${FIRST}`,
		`launch ${SECOND}`,
		`merge ${SECOND}`,
		REPORT_END,
	])
})

// joshuafolkken/kit#6871: the free lane is filled before the parent's triage, not left empty through it.
it('starts the next child before handing a parked child back for parent triage', async () => {
	const fixture = world([FIRST, SECOND], [FIRST])
	const end = await backlog_drive.run_loop(initial(), NO_WINDOW, ports(fixture))

	expect(end.reason).toBe('triage')
	expect(fixture.calls).toStrictEqual([`launch ${FIRST}`, `merge ${FIRST}`, `launch ${SECOND}`])
	expect(fixture.merged).toBe(0)
})

it('restores only this invocation’s active lane after a kill', async () => {
	const fixture = world([FIRST])
	const cut = { ...NO_WINDOW, window_ms: 0 }
	const first = await backlog_drive.run_loop(initial(), cut, ports(fixture))
	const events = [event(1, 'child-launch', '#1 dispatched')]
	const lanes = backlog_drive_restore.restore([FIRST, THIRD], events, [])
	const resumed = await backlog_drive.run_loop(initial(lanes), NO_WINDOW, ports(fixture))

	expect([first.reason, resumed.reason]).toStrictEqual(['window', 'stop'])
	expect(fixture.calls).toStrictEqual([`launch ${FIRST}`, `merge ${FIRST}`, REPORT_END])
})

it('stops launching at the declared maximum and reports', async () => {
	const fixture = world([FIRST, SECOND])

	fixture.max = 1
	const end = await backlog_drive.run_loop(initial(), NO_WINDOW, ports(fixture))

	expect(end.reason).toBe('stop')
	expect(fixture.calls).toStrictEqual([`launch ${FIRST}`, `merge ${FIRST}`, REPORT_STOP])
})
