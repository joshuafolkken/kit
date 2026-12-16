import { MS_PER_MINUTE } from '#scripts/lib/timeouts'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { describe, expect, it } from 'vitest'
import type { LedgerEntry } from './lane-ledger'
import { lane_phases, type PhaseSample } from './lane-phases'

// joshuafolkken/kit#8287: `josh lane:phases` reads each lane's phases off its ledger rows and its
// implementation marker, and prints each phase's median and sample count.

const ISSUE = 8266
const OTHER = 8257
const { PHASE } = lane_phases

function at(minute: number): string {
	return new Date(minute * MS_PER_MINUTE).toISOString()
}

function dispatch(minute: number, issue = ISSUE): LedgerEntry {
	return { kind: 'dispatch', at: at(minute), issue }
}

function merge(minute: number, issue = ISSUE): LedgerEntry {
	return { kind: 'merge', at: at(minute), issue }
}

// A `stage` row ending at `minute`, `minutes` long.
function stage_row(name: string, minute: number, minutes: number): LedgerEntry {
	return {
		kind: 'stage',
		at: at(minute),
		stage: name,
		elapsed_ms: minutes * MS_PER_MINUTE,
		issue: ISSUE,
	}
}

function ci_wait(minute: number, minutes: number): LedgerEntry {
	return stage_row('ci-wait', minute, minutes)
}

// A run:chain whose stages run back to back from `from`, each `[name, minutes]`.
function chain(from: number, stages: ReadonlyArray<[string, number]>, join = false): LedgerEntry {
	let minute = from
	const timed = stages.map(([name, minutes]) => {
		const stage = { name, at: at(minute), elapsed_ms: minutes * MS_PER_MINUTE }

		minute += minutes

		return stage
	})

	return {
		kind: 'chain',
		at: at(minute),
		issue: ISSUE,
		elapsed_ms: (minute - from) * MS_PER_MINUTE,
		join,
		stages: timed,
	}
}

function plan_event(minute: number, issue = ISSUE): RunEvent {
	return { pos: minute, at: at(minute), kind: 'plan', text: `#${String(issue)} plan` }
}

// A dispatch, an implement marker, a pre-review run of checks and the review brief, the reviewer's
// wait, the join's attest, then the ship, its CI wait and the merge — minutes from the dispatch.
const LANE: ReadonlyArray<LedgerEntry> = [
	dispatch(0),
	chain(10, [
		['check:related', 4],
		['run:review', 1],
	]),
	chain(20, [['review:attest', 1]], true),
	chain(21, [['ship', 10]], true),
	ci_wait(38, 4),
	merge(40),
]

function minutes_of(samples: ReadonlyArray<PhaseSample>): Record<string, number> {
	return Object.fromEntries(samples.map((sample) => [sample.phase, sample.ms / MS_PER_MINUTE]))
}

describe('lane_phases.phases_of', () => {
	it('bounds each phase by the dispatch, the marker, the chain runs, the ship and the merge', () => {
		const samples = lane_phases.phases_of(LANE, [plan_event(3)], ISSUE)

		expect(minutes_of(samples)).toEqual({
			[PHASE.PREP]: 3,
			[PHASE.IMPLEMENT]: 7,
			[PHASE.CHECK]: 4,
			[PHASE.REVIEW]: 7,
			[PHASE.SHIP]: 19,
			[PHASE.CI_WAIT]: 4,
			[PHASE.UNMEASURED]: 15,
		})
	})

	it('times the lane from the last dispatch before its first chain run', () => {
		const samples = lane_phases.phases_of(
			[dispatch(-30), dispatch(1), ...LANE],
			[plan_event(3)],
			ISSUE,
		)

		expect(minutes_of(samples)[PHASE.PREP]).toBe(2)
	})

	it('leaves prep and implement out where no marker of the lane falls before its first run', () => {
		const events = [plan_event(3, OTHER), plan_event(12)]
		const phases = lane_phases.phases_of(LANE, events, ISSUE).map((sample) => sample.phase)

		expect(phases).toEqual([PHASE.CHECK, PHASE.REVIEW, PHASE.SHIP, PHASE.CI_WAIT, PHASE.UNMEASURED])
	})
})

// joshuafolkken/kit#9827: push → merge splits without overlap into CI wait, followup beyond it, the
// other ship steps beyond both, and the rest as unmeasured. The ship runs from minute 21 to the merge at 40.
const SPLIT = [PHASE.CI_WAIT, PHASE.FOLLOWUP, PHASE.OTHER_SHIP, PHASE.UNMEASURED] as const

// LANE with its `stage` rows replaced by `rows`, as phase minutes.
function split_of(rows: ReadonlyArray<LedgerEntry>): Record<string, number> {
	const lane = LANE.filter((entry) => entry.kind !== 'stage')

	return minutes_of(lane_phases.phases_of([...lane, ...rows], [], ISSUE))
}

describe('lane_phases.phases_of — push → merge split', () => {
	// gate 21–24, commit 26–30, followup 27–39, CI wait 34–38: the gap 24–26 and 39–40 is unmeasured.
	it('counts a CI wait inside the followup once, and the parts plus unmeasured fill the span', () => {
		const minutes = split_of([
			stage_row('gate', 24, 3),
			stage_row('followup', 39, 12),
			ci_wait(38, 4),
			stage_row('commit', 30, 4),
		])

		expect(minutes).toMatchObject({
			[PHASE.CI_WAIT]: 4,
			[PHASE.FOLLOWUP]: 8,
			[PHASE.OTHER_SHIP]: 4,
			[PHASE.UNMEASURED]: 3,
		})
		expect(SPLIT.reduce((total, phase) => total + (minutes[phase] ?? 0), 0)).toBe(
			minutes[PHASE.SHIP],
		)
	})

	it('reads the whole span as unmeasured where no ship step was recorded', () => {
		const minutes = split_of([stage_row('gate', 15, 2)])

		expect(minutes).toMatchObject({ [PHASE.SHIP]: 19, [PHASE.UNMEASURED]: 19 })
		expect(minutes).not.toHaveProperty(PHASE.OTHER_SHIP)
		expect(minutes).not.toHaveProperty(PHASE.FOLLOWUP)
	})
})

describe('lane_phases.phases_of — concurrent stages', () => {
	it('counts the overlap of check stages run together once (joshuafolkken/kit#9140)', () => {
		const together: LedgerEntry = {
			kind: 'chain',
			at: at(12),
			issue: ISSUE,
			elapsed_ms: 2 * MS_PER_MINUTE,
			join: false,
			stages: [
				{ name: 'exports:unused', at: at(10), elapsed_ms: MS_PER_MINUTE },
				{ name: 'guard-tests', at: at(10), elapsed_ms: 2 * MS_PER_MINUTE },
			],
		}
		const samples = lane_phases.phases_of([dispatch(0), together], [], ISSUE)

		expect(minutes_of(samples)[PHASE.CHECK]).toBe(2)
	})
})

describe('lane_phases.phases_of — missing records', () => {
	it('leaves ship and CI out of an unmerged lane, and CI alone where no wait was recorded', () => {
		const unmerged = LANE.filter((entry) => entry.kind !== 'merge')
		const no_wait = minutes_of(
			lane_phases.phases_of(
				LANE.filter((entry) => entry.kind !== 'stage'),
				[],
				ISSUE,
			),
		)

		expect(minutes_of(lane_phases.phases_of(unmerged, [], ISSUE))).not.toHaveProperty(PHASE.SHIP)
		expect(no_wait).toMatchObject({ [PHASE.SHIP]: 19 })
		expect(no_wait).not.toHaveProperty(PHASE.CI_WAIT)
	})

	it('reads no review without a --join run, and nothing for another lane', () => {
		const pre_review = LANE.filter((entry) => entry.kind !== 'chain' || !entry.join)

		expect(minutes_of(lane_phases.phases_of(pre_review, [], ISSUE))).not.toHaveProperty(
			PHASE.REVIEW,
		)
		expect(lane_phases.phases_of(LANE, [plan_event(3)], OTHER)).toEqual([])
	})

	it('reads no phase of a lane whose dispatch before its first run fell outside the read', () => {
		const cut_off = LANE.filter((entry) => entry.kind !== 'dispatch')

		expect(lane_phases.phases_of(cut_off, [plan_event(3)], ISSUE)).toEqual([])
	})
})

describe('lane_phases.rows_of', () => {
	it('prints each phase median and its own sample count, in phase order', () => {
		const samples: ReadonlyArray<PhaseSample> = [
			{ phase: PHASE.SHIP, ms: 3 * MS_PER_MINUTE },
			{ phase: PHASE.PREP, ms: MS_PER_MINUTE },
			{ phase: PHASE.SHIP, ms: 5 * MS_PER_MINUTE },
			{ phase: PHASE.CI_WAIT, ms: 2 * MS_PER_MINUTE },
		]
		const rows = lane_phases.rows_of(samples)

		expect(lane_phases.text(rows, 2)).toBe(
			[
				'Lane phases over 2 lanes (median, samples):',
				'- prep & investigation: 1.0 min median / 1 lanes',
				'- push → merge: 4.0 min median / 2 lanes',
				'-   of which CI wait: 2.0 min median / 1 lanes',
			].join('\n'),
		)
	})
})

describe('lane_phases.merged_in', () => {
	it('takes the lanes whose last merge falls in the span, oldest first', () => {
		const entries = [merge(50, OTHER), merge(5), merge(200, 1), merge(20, OTHER)]
		const span = { from_ms: 0, to_ms: 100 * MS_PER_MINUTE }

		expect(lane_phases.merged_in(entries, span)).toEqual([ISSUE, OTHER])
	})
})
