import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { run_board_phase } from '#scripts/run/board/run-board-phase'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_event_stream, type RunEvent } from './run-event-stream'
import { run_event_stream_fixture } from './run-event-stream-fixture'

const make_directory = temporary_directory('suite')

// joshuafolkken/kit#2205: the append-only, ordered event stream. The pure module takes an explicit
// target, so the tests write to a temp file rather than resolving a run identity — the emit side is
// tested separately. Each acceptance criterion the stream itself carries is pinned here: monotonic
// positions, a positioned read, the degenerate last read, the bound and what it drops, and the refusal
// of a kind outside the one enumeration.

const KIND = run_event_stream.EVENT_KIND
const { EVENT_CAP } = run_event_stream
const { fill } = run_event_stream_fixture

const AT = '2026-09-21T00:00:00.000Z'
const REVIEW_STAGE = '#3521 review start'
const GATE_STAGE = '#3521 gate start'
const OTHER_ISSUE_STAGE = '#3522 gate start'
const SEED_PHASE = '#3520 implement'
const OPENING_LINE = 'opening lane #9499'
const TEMPORARY = make_directory('josh-run-event-stream-')

function fresh_target(): string {
	return path.join(TEMPORARY, `${randomUUID()}.jsonl`)
}

describe('run_event_stream.append — positions', () => {
	it('assigns a monotonically increasing position to each event', () => {
		const target = fresh_target()

		expect(run_event_stream.append(target, KIND.PLAN, 'planned', AT).position).toBe(1)
		expect(run_event_stream.append(target, KIND.CHILD_LAUNCH, 'launched #7', AT).position).toBe(2)
		expect(run_event_stream.append(target, KIND.MERGE, '#7 merged', AT).position).toBe(3)
	})

	it('continues the position across a fresh reader of the same target — a session cut', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.PLAN, 'planned', AT)
		run_event_stream.append(target, KIND.CUT, 'cut', AT)

		expect(run_event_stream.append(target, KIND.STOP, 'stopped', AT).position).toBe(3)
	})
})

// joshuafolkken/kit#6864: a park's ship stop is written beside its text and read back whole.
describe('run_event_stream.append_event — a park stop', () => {
	it('reads back the stop a park event was appended with', () => {
		const target = fresh_target()
		const stop = { stage: 'followup', cause: 'check' }

		run_event_stream.append_event(target, { at: AT, kind: KIND.PARK, text: '#7 parked', stop })

		expect(run_event_stream.read_events(target)[0]?.stop).toStrictEqual(stop)
	})
})

describe('run_event_stream.append — the one enumeration', () => {
	it('refuses a kind the enumeration does not name and appends nothing', () => {
		const target = fresh_target()
		const result = run_event_stream.append(target, 'gossip', 'not a session event', AT)

		expect(result.appended).toBe(false)
		expect(run_event_stream.read_events(target)).toHaveLength(0)
	})

	it('appends every enumerated kind', () => {
		const target = fresh_target()

		for (const kind of run_event_stream.EVENT_KINDS) {
			expect(run_event_stream.append(target, kind, 'x', AT).appended).toBe(true)
		}

		expect(run_event_stream.read_events(target)).toHaveLength(run_event_stream.EVENT_KINDS.length)
	})
})

describe('run_event_stream.read_from — a positioned read', () => {
	it('returns every event after the position, in order, with the next position', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.PLAN, 'planned', AT)
		run_event_stream.append(target, KIND.MERGE, '#7 merged', AT)
		run_event_stream.append(target, KIND.PARK, '#8 parked', AT)

		const read = run_event_stream.read_from(target, 1)

		expect(read.events.map((event) => event.text)).toStrictEqual(['#7 merged', '#8 parked'])
		expect(read.next_position).toBe(3)
	})

	it('returns the whole stream from position zero', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.PLAN, 'planned', AT)
		run_event_stream.append(target, KIND.STOP, 'stopped', AT)

		expect(run_event_stream.read_from(target, 0).events).toHaveLength(2)
	})

	it('returns an empty read and position zero for an absent stream', () => {
		expect(run_event_stream.read_from(fresh_target(), 0)).toStrictEqual({
			events: [],
			next_position: 0,
		})
	})
})

describe('run_event_stream.read_last — the degenerate read', () => {
	it('returns the newest event', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.PLAN, 'planned', AT)
		run_event_stream.append(target, KIND.MERGE, '#7 merged', AT)

		expect(run_event_stream.read_last(target)?.text).toBe('#7 merged')
	})

	it('returns undefined for an empty stream', () => {
		expect(run_event_stream.read_last(fresh_target())).toBeUndefined()
	})

	it('skips trace events so a ship stage never hides the run position', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.MERGE, '#7 merged', AT)
		run_event_stream.append(target, KIND.SHIP_STAGE, '#7 report done', AT)

		expect(run_event_stream.read_last(target)?.kind).toBe(KIND.MERGE)
	})

	// joshuafolkken/kit#2437: the heartbeat reaches a relay through the stream but is not a position.
	it('appends a heartbeat and skips it for the last position', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.MERGE, '#7 merged', AT)
		const heartbeat = run_event_stream.append(target, KIND.HEARTBEAT, 'at 10:00 · next 10:15', AT)

		expect(heartbeat.appended).toBe(true)
		expect(run_event_stream.read_from(target, 1).events[0]?.kind).toBe(KIND.HEARTBEAT)
		expect(run_event_stream.read_last(target)?.kind).toBe(KIND.MERGE)
	})

	it('returns undefined for a stream holding only trace events', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.SHIP_STAGE, '#7 gate start', AT)

		expect(run_event_stream.read_last(target)).toBeUndefined()
	})
})

const STOPPED_TEXT = '#7 ship stopped at gate'

// joshuafolkken/kit#4765: the stop stays the position `run:step` answers.
describe('run_event_stream.read_last — a failed relaunch', () => {
	it('skips a failed relaunch so the ship stop stays the position', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.SHIP_STOP, STOPPED_TEXT, AT)
		run_event_stream.append(target, KIND.RELAUNCH_FAILED, '#7 could not be relaunched: x', AT)

		expect(run_event_stream.read_last(target)?.kind).toBe(KIND.SHIP_STOP)
	})

	// joshuafolkken/kit#5032: the sampler's sleep lands while a lane stands at its stop.
	it('skips a host sleep so the ship stop stays the position', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.SHIP_STOP, STOPPED_TEXT, AT)
		run_event_stream.append(target, KIND.SLEEP, 'host slept 30.0 min', AT)

		expect(run_event_stream.read_last(target)?.kind).toBe(KIND.SHIP_STOP)
	})
})

// joshuafolkken/kit#2464: the stall episode ends at a dispatch, not at the next event of any kind.
function events_of(kinds: ReadonlyArray<string>): ReadonlyArray<RunEvent> {
	return kinds.map((kind, index) => ({ pos: index + 1, at: AT, kind, text: kind }))
}

describe('run_event_stream.has_since — an episode that ends at the reset kind', () => {
	it('finds the kind after the newest reset, whatever else lands in between', () => {
		const events = events_of([KIND.CHILD_LAUNCH, KIND.STALL, KIND.MERGE, KIND.HEARTBEAT, KIND.PARK])

		expect(run_event_stream.has_since(events, KIND.STALL, KIND.CHILD_LAUNCH)).toBe(true)
	})

	it('does not find a kind the newest reset came after', () => {
		const events = events_of([KIND.STALL, KIND.MERGE, KIND.CHILD_LAUNCH, KIND.MERGE])

		expect(run_event_stream.has_since(events, KIND.STALL, KIND.CHILD_LAUNCH)).toBe(false)
	})

	it('searches the whole stream when no reset has happened yet', () => {
		const events = events_of([KIND.PLAN, KIND.STALL, KIND.MERGE])

		expect(run_event_stream.has_since(events, KIND.STALL, KIND.CHILD_LAUNCH)).toBe(true)
		expect(run_event_stream.has_since([], KIND.STALL, KIND.CHILD_LAUNCH)).toBe(false)
	})
})

describe('run_event_stream.format_event — the line a reader relays', () => {
	it('joins the instant, the kind and the text into one legible line', () => {
		const line = run_event_stream.format_event({
			pos: 4,
			at: AT,
			kind: KIND.MERGE,
			text: '#7 merged',
		})

		expect(line).toContain(AT)
		expect(line).toContain(KIND.MERGE)
		expect(line).toContain('#7 merged')
	})
})

describe('run_event_stream.append — the bound', () => {
	it('keeps at most EVENT_CAP events and drops the oldest', () => {
		const target = fresh_target()
		const overflow = run_event_stream.EVENT_CAP + 1

		fill(target, KIND.MERGE, overflow, (index) => `#${String(index)} merged`)

		const events = run_event_stream.read_events(target)

		expect(events).toHaveLength(run_event_stream.EVENT_CAP)
		expect(events[0]?.text).toBe('#1 merged')
		expect(events[0]?.pos).toBe(2)
	})

	it('keeps positions monotonic after the oldest have rolled off', () => {
		const target = fresh_target()
		const overflow = run_event_stream.EVENT_CAP + 5

		fill(target, KIND.MERGE, overflow, () => 'merged')

		expect(run_event_stream.read_last(target)?.pos).toBe(overflow)
	})

	it('drops the oldest trace events before a position such as a cut', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.CUT, '#3245 cut', AT)

		fill(target, KIND.SHIP_STAGE, EVENT_CAP, (index) => `stage ${String(index)}`)

		const events = run_event_stream.read_events(target)

		expect(events).toHaveLength(run_event_stream.EVENT_CAP)
		expect(events[0]?.kind).toBe(KIND.CUT)
		expect(events[1]?.text).toBe('stage 1')
	})
})

// joshuafolkken/kit#3430: a filing is what `run:board` reports the run found, not a liveness line.
describe('run_event_stream.append — the bound keeps the findings', () => {
	it('drops a newer liveness trace before an older filing or note', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.FILED, '#3438 Count the seats', AT)
		run_event_stream.append(target, KIND.NOTE, '#3415 gate slowed', AT)

		fill(target, KIND.HEARTBEAT, EVENT_CAP, (index) => `beat ${String(index)}`)

		const kinds = run_event_stream.read_events(target).map((event) => event.kind)

		expect(kinds.slice(0, 2)).toStrictEqual([KIND.FILED, KIND.NOTE])
	})
})

// Lines the bound may not drop, one lane-phase per slot — a full stream unless `count` says fewer.
function fill_with_lane_phases(target: string, count = EVENT_CAP): void {
	fill(target, KIND.LANE_PHASE, count, (index) => `#${String(index)} implement`)
}

function ship_stages_of(target: string): ReadonlyArray<string> {
	return run_event_stream
		.read_events(target)
		.filter((event) => event.kind === KIND.SHIP_STAGE)
		.map((event) => event.text)
}

// joshuafolkken/kit#3521: the newest ship-stage is the board's only record of a lane past implement.
describe('run_event_stream.append — the bound keeps each issue’s newest ship stage', () => {
	it('keeps a ship stage appended to a stream full of positions', () => {
		const target = fresh_target()

		fill_with_lane_phases(target)
		run_event_stream.append(target, KIND.SHIP_STAGE, REVIEW_STAGE, AT)

		const events = run_event_stream.read_events(target)
		const last = events.at(-1)

		expect(events).toHaveLength(run_event_stream.EVENT_CAP)
		expect(last?.text).toBe(REVIEW_STAGE)
		expect(last === undefined ? undefined : run_board_phase.phase_of(last)).toBe('review')
	})

	it('drops an older ship stage of the same issue before its newest', () => {
		const target = fresh_target()

		// The seed sits before the older stage, so a plain roll-off would take the seed, not the stage.
		run_event_stream.append(target, KIND.LANE_PHASE, SEED_PHASE, AT)
		run_event_stream.append(target, KIND.SHIP_STAGE, REVIEW_STAGE, AT)
		fill_with_lane_phases(target, run_event_stream.EVENT_CAP - 2)
		run_event_stream.append(target, KIND.SHIP_STAGE, GATE_STAGE, AT)

		expect(ship_stages_of(target)).toStrictEqual([GATE_STAGE])
		expect(run_event_stream.read_events(target)[0]?.text).toBe(SEED_PHASE)
	})

	it('keeps the newest ship stage of every issue, not only the newest overall', () => {
		const target = fresh_target()

		fill_with_lane_phases(target)
		run_event_stream.append(target, KIND.SHIP_STAGE, REVIEW_STAGE, AT)
		run_event_stream.append(target, KIND.SHIP_STAGE, OTHER_ISSUE_STAGE, AT)

		expect(ship_stages_of(target)).toStrictEqual([REVIEW_STAGE, OTHER_ISSUE_STAGE])
	})
})

// joshuafolkken/kit#9499: a lane opening is what `lane:stats` measures a yielded Issue's offer wait from.
describe('run_event_stream.append — the bound keeps lane openings longest', () => {
	it('drops newer setup lines before an older lane opening', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.SETUP, OPENING_LINE, AT)
		fill(target, KIND.SETUP, EVENT_CAP, (index) => `installing #${String(index)}`)

		const events = run_event_stream.read_events(target)

		expect(events).toHaveLength(EVENT_CAP)
		expect(events[0]?.text).toBe(OPENING_LINE)
	})

	it('still holds the cap on a stream of positions and openings, oldest opening first', () => {
		const target = fresh_target()

		run_event_stream.append(target, KIND.LANE_PHASE, SEED_PHASE, AT)
		fill(target, KIND.SETUP, EVENT_CAP, (index) => `opening lane #${String(index)}`)

		const events = run_event_stream.read_events(target)

		expect(events).toHaveLength(EVENT_CAP)
		expect(events[0]?.text).toBe(SEED_PHASE)
		expect(events[1]?.text).toBe('opening lane #1')
	})
})

describe('run_event_stream.read_events — a malformed line', () => {
	it('skips an unparsable line rather than failing the whole stream', () => {
		const target = fresh_target()
		const good = JSON.stringify({ pos: 9, at: AT, kind: 'merge', text: 'ok' })

		run_event_stream.append(target, KIND.PLAN, 'planned', AT)
		writeFileSync(target, `not json\n${good}\n`)

		const events = run_event_stream.read_events(target)

		expect(events).toHaveLength(1)
		expect(events[0]?.text).toBe('ok')
	})
})
