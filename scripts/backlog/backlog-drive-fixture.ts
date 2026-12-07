import type { MergeTokenRead } from '#scripts/run/merge/run-merge-token'
import { backlog_budget } from './backlog-budget'
import { backlog_drive, type DriveState, type LoopPorts, type OfferRead } from './backlog-drive'
import type { DriveLaunch } from './backlog-drive-launch-pass'

// The scripted ports every `backlog_drive` suite drives the loop through — one copy, so the suites
// cannot drift on how a child finishes, a merge answers or an offer is queued.

const ACTIVE = '2026-09-24T00:00:00.000Z'
const START_MS = Date.parse(ACTIVE)
const POLL_MS = 5000
const OFFER_MS = backlog_budget.OFFER_INTERVAL_MS
const CONFIG = {
	poll_ms: POLL_MS,
	offer_ms: OFFER_MS,
	idle_offer_ms: backlog_budget.IDLE_OFFER_INTERVAL_MS,
	check_ms: backlog_budget.LISTING_CHECK_INTERVAL_MS,
	window_ms: undefined,
}
const FIRST_CHILD = '2400'
const SECOND_CHILD = '2401'
const OFFERED = '2500'
const OFFERED_TOO = '2501'
// The next-issue token `run:merge` prints after an ordinary merge.
const NEXT_TOKEN = '2600'
// A free-lane answer above any offer a suite queues, so only a suite that sets one meets the limit.
const ROOMY_POOL = 6

interface Harness {
	ports: LoopPorts
	calls: Array<string>
	offers: Array<DriveState>
	states: Array<DriveState>
	holds: Array<string | undefined>
	idles: Array<DriveState>
	pauses: Array<string>
}

interface Script {
	finished?: ReadonlyArray<string>
	// Lanes this run launched outside the loop, adopted on the first offered pass that does not hold them.
	adoptable?: ReadonlyArray<string>
	// A scripted token is `run:merge`'s control verdict unless the child is in `offered`, whose token is
	// the next offer passed through; an unscripted child answers the offer's `NEXT_TOKEN`.
	merges?: ReadonlyMap<string, string>
	offered?: ReadonlyArray<string>
	// Children `run:merge` handled as parked, withdrawn, yielded or failed rather than merged; every other
	// reads as merged.
	parked?: ReadonlyArray<string>
	human_review?: ReadonlyArray<string>
	withdrawn?: ReadonlyArray<string>
	yielded?: ReadonlyArray<string>
	unmerged?: ReadonlyArray<string>
	offers?: ReadonlyArray<OfferRead | undefined>
	// Launches that failed after `lane:open` took a lane, and ones `lane:open` itself refused.
	failed_launches?: ReadonlyArray<string>
	unopened_launches?: ReadonlyArray<string>
	// Issues their measurement declaration closed, so the launch took no lane.
	measured_launches?: ReadonlyArray<string>
	// Issues whose measurement declaration had no sample yet, so the launch waited without a lane.
	unsampled_launches?: ReadonlyArray<string>
	// Issues over the size bar their split-only unit split, so the launch took no lane.
	split_launches?: ReadonlyArray<string>
	// The free-lane answers in order, the last repeating; unset reads as a pool with room to spare.
	free_lanes?: ReadonlyArray<number>
	// The limit-room answers in order, the last repeating; unset reads as the free-lane answers.
	limit_room?: ReadonlyArray<number>
	// The issues that already hold a kept lane; unset reads as none.
	kept_lanes?: ReadonlyArray<string>
	// How many open issues owe an `auto-ok` judgement; unset reads as none.
	judgement_owed?: number
	// The memory-hold answers in order, the last repeating; unset reads as memory to spare.
	memory_held?: ReadonlyArray<boolean>
	// The usage-limit answers in order, the last repeating; unset reads as no limit in force.
	usage_limited?: ReadonlyArray<boolean>
	// The `main:sync` hold answers in order, the last repeating; unset reads as a clean checkout.
	sync_held?: ReadonlyArray<boolean>
	// Whether the retrospective unit exited 0; unset reads as a unit that did.
	retrospective?: boolean
	// When `run:add` handed the run an issue, in ms from the start; unset reads as never.
	added_at_ms?: number
	// When `lane:limit` raised the limit, in ms from the start; unset reads as never.
	raised_at_ms?: number
	// Whether a named issue is left to dispatch; unset reads as none.
	is_named_left?: boolean
	// When the `auto-ok` listing changed, in ms from the start; unset reads as never.
	listed_at_ms?: number
}

function offer(verdict: string, issues: ReadonlyArray<string> = []): OfferRead {
	return { verdict, issues, retries: 0 }
}

function merge_token(script: Script, issue: string): MergeTokenRead {
	const token = script.merges?.get(issue)

	if (token === undefined) return { token: NEXT_TOKEN, is_offer: true }

	return { token, is_offer: script.offered?.includes(issue) === true }
}

type MergeOutcome = Awaited<ReturnType<LoopPorts['merge']>>['outcome']

function merge_outcome(script: Script, issue: string): MergeOutcome {
	const scripted: ReadonlyArray<[ReadonlyArray<string> | undefined, MergeOutcome]> = [
		[script.parked, 'parked'],
		[script.human_review, 'human-review'],
		[script.withdrawn, 'withdrawn'],
		[script.yielded, 'yielded'],
		[script.unmerged, 'failed'],
	]

	return scripted.find(([issues]) => issues?.includes(issue) === true)?.[1] ?? 'merged'
}

// The yield notes on the stream: each `yielded` merge notes one at the clock's time, as the child's own
// `lane:plan` does, and a park — a trip's or a refused launch's `run:stalled` — is recorded in `calls`.
function yield_ports(
	calls: Array<string>,
	now: () => Date,
): Pick<LoopPorts, 'yields' | 'park' | 'stall'> & { note: (issue: string) => void } {
	const notes = new Map<string, Array<string>>()

	return {
		note: (issue) => {
			notes.set(issue, [...(notes.get(issue) ?? []), now().toISOString()])
		},
		yields: async (issue) => notes.get(issue) ?? [],
		park: async (issue) => {
			calls.push(`park ${issue}`)
		},
		stall: async (issue, outcome) => {
			calls.push(`stall ${issue} ${outcome}`)
		},
	}
}

// The child-facing ports: a finished child is merged once and then reads as gone. A yielding child
// gives its lane back as soon as it starts, so one launched again reads as finished at once.
function child_ports(
	script: Script,
	calls: Array<string>,
	note: (issue: string) => void,
): Pick<LoopPorts, 'adoptable' | 'is_finished' | 'merge'> {
	const finished = new Set(script.finished)
	const adoptable = new Set(script.adoptable)

	return {
		is_finished: (issue) => finished.has(issue) || script.yielded?.includes(issue) === true,
		adoptable: async (in_flight) => {
			const adopting = [...adoptable].filter((issue) => !in_flight.includes(issue))

			for (const issue of adopting) adoptable.delete(issue)

			return adopting
		},
		merge: async (issue) => {
			calls.push(`merge ${issue}`)
			finished.delete(issue)
			const outcome = merge_outcome(script, issue)

			if (outcome === 'yielded') note(issue)

			return { ...merge_token(script, issue), outcome }
		},
	}
}

function launch_outcome(script: Script, issue: string): DriveLaunch {
	const scripted: ReadonlyArray<[DriveLaunch, ReadonlyArray<string> | undefined]> = [
		['measured', script.measured_launches],
		['unsampled', script.unsampled_launches],
		['split', script.split_launches],
		['failed', script.failed_launches],
		['unopened', script.unopened_launches],
	]
	const found = scripted.find(([, issues]) => issues?.includes(issue) === true)

	return found?.[0] ?? 'launched'
}

// The dispatch-facing ports: offers answer from the script's queue, then `wait`.
function dispatch_ports(
	script: Script,
	calls: Array<string>,
	offers: Array<DriveState>,
): Pick<LoopPorts, 'offer' | 'launch' | 'judgement_owed'> {
	const queue = [...(script.offers ?? [])]

	return {
		judgement_owed: async () => {
			calls.push('judgement')

			return script.judgement_owed ?? 0
		},
		offer: async (asked) => {
			calls.push('offer')
			offers.push(asked)

			return queue.length === 0 ? offer('wait') : queue.shift()
		},
		launch: async (issue) => {
			calls.push(`launch ${issue}`)

			return launch_outcome(script, issue)
		},
	}
}

// The lane room, each read answered from the script's queue, the last answer repeating.
function room_ports(script: Script): Pick<LoopPorts, 'free_lanes' | 'limit_room' | 'has_lane'> {
	const free = [...(script.free_lanes ?? [ROOMY_POOL])]
	const room = [...(script.limit_room ?? script.free_lanes ?? [ROOMY_POOL])]

	return {
		free_lanes: async () => (free.length > 1 ? free.shift() : free[0]) ?? ROOMY_POOL,
		limit_room: async () => (room.length > 1 ? room.shift() : room[0]) ?? ROOMY_POOL,
		has_lane: async (issue) => script.kept_lanes?.includes(issue) === true,
	}
}

// One scripted answer queue, the last answer repeating.
function queued(answers: ReadonlyArray<boolean> | undefined): () => Promise<boolean> {
	const queue = [...(answers ?? [false])]

	return async () => (queue.length > 1 ? queue.shift() : queue[0]) ?? false
}

// The memory and usage-limit holds, answered from the script's queues.
function memory_port(script: Script): Pick<LoopPorts, 'memory_held' | 'usage_limited'> {
	return { memory_held: queued(script.memory_held), usage_limited: queued(script.usage_limited) }
}

// The retrospective unit, its start recorded in `calls`.
function retrospective_port(script: Script, calls: Array<string>): LoopPorts['retrospective'] {
	return async () => {
		calls.push('retrospective unit')

		return script.retrospective ?? true
	}
}

function is_seen_since(at_ms: number | undefined, since_ms: number, now: () => Date): boolean {
	if (at_ms === undefined) return false
	const event_ms = START_MS + at_ms

	return event_ms >= since_ms && event_ms <= now().getTime()
}

type RecordPorts = Pick<
	LoopPorts,
	'added_since' | 'raised_since' | 'named_left' | 'listing_changed'
>

// The `auto-ok` listing's ETag check: the change reads once, at the first check the clock has reached it.
function listing_port(script: Script, now: () => Date): LoopPorts['listing_changed'] {
	const read = { since_ms: -Infinity }

	return async () => {
		const is_changed = is_seen_since(script.listed_at_ms, read.since_ms, now)

		read.since_ms = now().getTime() + 1

		return is_changed
	}
}

// The run's own records: a `run:add`, a `lane:limit` raise or a listing change reads as written once
// the clock reaches it.
function record_ports(script: Script, now: () => Date): RecordPorts {
	return {
		added_since: async (since_ms) => is_seen_since(script.added_at_ms, since_ms, now),
		raised_since: async (since_ms) => is_seen_since(script.raised_at_ms, since_ms, now),
		named_left: async () => script.is_named_left === true,
		listing_changed: listing_port(script, now),
	}
}

// A port the suites do not read: the scripted ports read no process table or stream, so a tick has no
// snapshot to take, and a suite reading the shortfall or the park sweep passes its own port
// (`backlog-drive-idle.test.ts`, `backlog-drive-park-sweep.test.ts`).
async function unread(): Promise<void> {
	await Promise.resolve()
}

// The loop-facing ports: a clock the sleeps advance, and the finish and state records.
function loop_ports(
	script: Script,
	calls: Array<string>,
	states: Array<DriveState>,
): Pick<LoopPorts, 'now' | 'begin_tick' | 'sleep' | 'finish' | 'on_state'> & RecordPorts {
	let now_ms = START_MS

	function now(): Date {
		return new Date(now_ms)
	}

	return {
		now,
		begin_tick: unread,
		...record_ports(script, now),
		sleep: async (milliseconds) => {
			now_ms += milliseconds
		},
		finish: async () => {
			calls.push('finish')
		},
		on_state: (next) => {
			states.push(next)
		},
	}
}

// The reports an offered pass leaves, kept for the suite to read.
function report_ports(
	holds: Array<string | undefined>,
	idles: Array<DriveState>,
	pauses: Array<string>,
): Pick<LoopPorts, 'hold' | 'idle' | 'parks' | 'shortfall' | 'paused'> {
	return {
		hold: async (reason) => {
			holds.push(reason)
		},
		idle: async (idle_state) => {
			idles.push(idle_state)
		},
		parks: unread,
		shortfall: unread,
		paused: async () => {
			pauses.push('paused')
		},
	}
}

type ClockedPorts = ReturnType<typeof loop_ports> &
	ReturnType<typeof child_ports> &
	Pick<LoopPorts, 'yields' | 'park' | 'stall'>

// The clock and the ports that read it: a yield note is stamped with the clock's time.
function clocked_ports(
	script: Script,
	calls: Array<string>,
	states: Array<DriveState>,
): ClockedPorts {
	const loop = loop_ports(script, calls, states)
	const { note, ...yielding } = yield_ports(calls, loop.now)

	return { ...loop, ...yielding, ...child_ports(script, calls, note) }
}

function harness(script: Script): Harness {
	const calls: Array<string> = []
	const offers: Array<DriveState> = []
	const states: Array<DriveState> = []
	const holds: Array<string | undefined> = []
	const idles: Array<DriveState> = []
	const pauses: Array<string> = []

	return {
		calls,
		offers,
		states,
		holds,
		idles,
		pauses,
		ports: {
			...clocked_ports(script, calls, states),
			...dispatch_ports(script, calls, offers),
			...room_ports(script),
			...memory_port(script),
			sync_held: queued(script.sync_held),
			...report_ports(holds, idles, pauses),
			retrospective: retrospective_port(script, calls),
		},
	}
}

// A run already past its settling window (`backlog-drive-state.ts`): only the seeded test starts in it.
function state(in_flight: ReadonlyArray<string> = []): DriveState {
	return { ...backlog_drive.initial_state(in_flight, ACTIVE), settling_until_ms: undefined }
}

const backlog_drive_fixture = {
	ACTIVE,
	CONFIG,
	FIRST_CHILD,
	OFFERED,
	OFFERED_TOO,
	POLL_MS,
	SECOND_CHILD,
	harness,
	offer,
	state,
}

export type { Harness, Script }
export { backlog_drive_fixture }
