import { MS_PER_MINUTE } from '#scripts/lib/timeouts'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { describe, expect, it } from 'vitest'
import type { LedgerEntry } from './lane-ledger'
import { lane_stats } from './lane-stats'
import { lane_stop_stats } from './lane-stop-stats'

// joshuafolkken/kit#3789: one ledger period reduces to a row per ship stop reason — how long the ship
// stayed stopped until the same issue's next ship stage started, and how many stops nothing resumed.
// joshuafolkken/kit#3997: a re-dispatch or a park ends the wait as well, and the row carries its total.

const NOW = Date.parse('2026-10-14T12:00:00.000Z')
const WINDOW = lane_stats.window_of(1, NOW)
const ISSUE = 3789
const OTHER_ISSUE = 3790
const REVIEW = 'review'
const GATE = 'gate'
const PREFLIGHT = 'preflight'
const LIVE_EVIDENCE = 'live-evidence'
const NOT_MEASURED = 'not measured'
const UNENDED = [NOT_MEASURED, NOT_MEASURED, NOT_MEASURED, '0']

function minutes_before_now(minutes: number): string {
	return new Date(NOW - minutes * MS_PER_MINUTE).toISOString()
}

// The stop variant alone: a test spreads a free-text `cause` onto it.
function stop(
	reason: string,
	minutes_before: number,
	issue = ISSUE,
): Extract<LedgerEntry, { kind: 'stop' }> {
	return { kind: 'stop', at: minutes_before_now(minutes_before), issue, reason }
}

// A ship stage of one minute that started `started_before` minutes ago.
function stage_started(started_before: number, issue = ISSUE): LedgerEntry {
	return {
		kind: 'stage',
		at: minutes_before_now(started_before - 1),
		stage: 'preflight',
		elapsed_ms: MS_PER_MINUTE,
		issue,
	}
}

function dispatch(minutes_before: number): LedgerEntry {
	return { kind: 'dispatch', at: minutes_before_now(minutes_before), issue: ISSUE }
}

function park(text: string, minutes_before: number): RunEvent {
	return { pos: 1, at: minutes_before_now(minutes_before), kind: 'park', text }
}

// Every cell of one reason's row, the reason included.
function cells_of(
	entries: ReadonlyArray<LedgerEntry>,
	reason: string,
	events: ReadonlyArray<RunEvent> = [],
): Array<string> | undefined {
	const rows = lane_stop_stats
		.table(entries, WINDOW, events)
		.split('\n')
		.map((line) => line.slice(2, -2).split(' | '))

	return rows.find(([first]) => first === reason)
}

// The wait cells of one reason's row, without the reason and the causes.
function row_of(
	entries: ReadonlyArray<LedgerEntry>,
	reason: string,
	events: ReadonlyArray<RunEvent> = [],
): Array<string> | undefined {
	return cells_of(entries, reason, events)?.slice(1, -1)
}

function causes_of(entries: ReadonlyArray<LedgerEntry>, reason: string): string | undefined {
	return cells_of(entries, reason)?.at(-1)
}

describe('lane_stop_stats.table — the rows', () => {
	it('prints a row for every stop reason, conflict beside the ship stages', () => {
		const names = lane_stop_stats
			.table([], WINDOW)
			.split('\n')
			.slice(2)
			.map((line) => line.slice(2, -2).split(' | ', 1)[0])

		expect(names).toStrictEqual([...lane_stop_stats.REASONS])
		expect(names).toContain('conflict')
	})

	it('prints the wait columns, the total beside the median and the maximum', () => {
		const [header] = lane_stop_stats.table([], WINDOW).split('\n', 1)

		expect(header).toBe(
			'| stop | wait median (min) | wait max (min) | wait total (min) | runs | not resumed | causes |',
		)
	})

	it('prints not measured, never zero, for a reason nothing stopped at', () => {
		expect(row_of([], GATE)).toStrictEqual([...UNENDED, '0'])
	})
})

describe('lane_stop_stats.table — the wait from a stop to the next ship', () => {
	it('times each stop to the start of the next ship stage of the same issue', () => {
		const entries = [
			stop(REVIEW, 60),
			stage_started(58),
			stop(REVIEW, 40),
			stage_started(34),
			stop(REVIEW, 20),
			stage_started(10),
		]

		expect(row_of(entries, REVIEW)).toStrictEqual(['6.0', '10.0', '18.0', '3', '0'])
	})

	it('keeps each reason on its own row', () => {
		const entries = [stop(REVIEW, 30), stage_started(25), stop(GATE, 20), stage_started(18)]

		expect(row_of(entries, REVIEW)).toStrictEqual(['5.0', '5.0', '5.0', '1', '0'])
		expect(row_of(entries, GATE)).toStrictEqual(['2.0', '2.0', '2.0', '1', '0'])
	})

	it('reads no resumption off another issue, nor off the stage that stopped', () => {
		const stopped_stage = stage_started(31)
		const entries = [stopped_stage, stop(GATE, 30), stage_started(20, OTHER_ISSUE)]

		expect(row_of(entries, GATE)).toStrictEqual([...UNENDED, '1'])
	})
})

describe('lane_stop_stats.table — a re-dispatch or a park ends the wait', () => {
	it('ends the wait at a re-dispatch of the same issue, before the new lane ships', () => {
		const entries = [stop(GATE, 50), dispatch(30), stage_started(20)]

		expect(row_of(entries, GATE)).toStrictEqual(['20.0', '20.0', '20.0', '1', '0'])
	})

	it('ends the wait at a park of the same issue on the run’s event stream', () => {
		const events = [
			park(`#${String(OTHER_ISSUE)} parked`, 40),
			park(`#${String(ISSUE)} parked`, 20),
		]

		expect(row_of([stop(REVIEW, 50)], REVIEW, events)).toStrictEqual([
			'30.0',
			'30.0',
			'30.0',
			'1',
			'0',
		])
	})

	it('reads a release to wait on blockers as a park, and takes the earliest end', () => {
		const events = [park(`#${String(ISSUE)} waiting on #${String(OTHER_ISSUE)}`, 55)]
		const entries = [stop(GATE, 60), stage_started(50)]

		expect(row_of(entries, GATE, events)).toStrictEqual(['5.0', '5.0', '5.0', '1', '0'])
	})
})

describe('lane_stop_stats.table — a stop nothing ended', () => {
	it('counts an abandoned stop as not resumed, outside the median, the maximum and the total', () => {
		const entries = [stop(REVIEW, 50), stage_started(46), stop(REVIEW, 30)]

		expect(row_of(entries, REVIEW)).toStrictEqual(['4.0', '4.0', '4.0', '1', '1'])
	})

	it('leaves out a stop recorded before the period', () => {
		const day_and_a_half = 36 * 60

		expect(row_of([stop(GATE, day_and_a_half)], GATE)).toStrictEqual([...UNENDED, '0'])
	})
})

// joshuafolkken/kit#3998: each row counts its stops by cause, so the share the infrastructure took is a
// number rather than a guess.
describe('lane_stop_stats.table — the causes', () => {
	it('counts a reason’s stops by cause, the most frequent first', () => {
		const entries = [
			{ ...stop(GATE, 30), cause: 'check' },
			{ ...stop(GATE, 20), cause: 'infra' },
			{ ...stop(GATE, 10), cause: 'infra' },
		]

		expect(causes_of(entries, GATE)).toBe('infra 2, check 1')
	})

	// joshuafolkken/kit#4431: a review stop on no finding counts under its own cause.
	it('counts a review stop on a refused attestation apart from its findings', () => {
		const entries = [
			{ ...stop(REVIEW, 30), cause: 'finding' },
			{ ...stop(REVIEW, 20), cause: 'attest' },
			{ ...stop(REVIEW, 10), cause: 'finding' },
		]

		expect(causes_of(entries, REVIEW)).toBe('finding 2, attest 1')
	})

	it('counts a stop recorded before it carried a cause as unrecorded', () => {
		expect(causes_of([stop(REVIEW, 10)], REVIEW)).toBe('unrecorded 1')
	})

	it('prints a dash for a reason nothing stopped at', () => {
		expect(causes_of([], GATE)).toBe('-')
	})
})

// joshuafolkken/kit#4166: a preflight stop counts under each precondition it found unmet, so the one
// worth meeting before a ship is a number; an older stop still counts under its cause.
describe('lane_stop_stats.table — the unmet preconditions', () => {
	it('counts a preflight stop under every precondition it named', () => {
		const entries = [
			{
				...stop(PREFLIGHT, 30),
				cause: 'check',
				preconditions: [LIVE_EVIDENCE, 'classification'],
			},
			{ ...stop(PREFLIGHT, 20), cause: 'check', preconditions: [LIVE_EVIDENCE] },
		]

		expect(causes_of(entries, PREFLIGHT)).toBe('live-evidence 2, classification 1')
	})

	it('counts an older preflight stop beside them under its cause, or as unrecorded', () => {
		const entries = [
			{ ...stop(PREFLIGHT, 30), cause: 'check', preconditions: ['lock'] },
			{ ...stop(PREFLIGHT, 20), cause: 'check' },
			stop(PREFLIGHT, 10),
		]

		expect(causes_of(entries, PREFLIGHT)).toBe('lock 1, check 1, unrecorded 1')
	})

	// joshuafolkken/kit#5228: a ship whose pre-detach `test:pinned` stopped names it `unpinned`.
	it('counts a stop the pre-detach test:pinned check made under unpinned', () => {
		const entries = [
			{ ...stop(PREFLIGHT, 30), cause: 'check', preconditions: ['unpinned'] },
			{ ...stop(PREFLIGHT, 20), cause: 'check', preconditions: ['pre-detach', 'unpinned'] },
		]

		expect(causes_of(entries, PREFLIGHT)).toBe('unpinned 2, pre-detach 1')
	})
})

// joshuafolkken/kit#5203: an `unplanned` stop after the same issue's `check:related` printed the answer
// counts apart, so the stops the earlier notice did not prevent are a number.
function notice(minutes_before: number, issue = ISSUE): LedgerEntry {
	return {
		kind: 'unplanned-notice',
		at: minutes_before_now(minutes_before),
		issue,
		files: ['scripts/gate/gate-plan.ts'],
	}
}

function unplanned_stop(minutes_before: number, issue = ISSUE): LedgerEntry {
	return {
		kind: 'stop',
		at: minutes_before_now(minutes_before),
		issue,
		reason: PREFLIGHT,
		preconditions: ['unplanned'],
	}
}

describe('lane_stop_stats.table — an unplanned stop after the check:related notice', () => {
	it('counts an unplanned stop after the notice as noticed, one before it or on another issue as not', () => {
		const entries = [
			notice(40),
			unplanned_stop(30),
			unplanned_stop(50),
			unplanned_stop(20, OTHER_ISSUE),
		]

		expect(causes_of(entries, PREFLIGHT)).toBe('unplanned 2, unplanned (noticed) 1')
	})

	it('leaves every other precondition of a noticed stop as it is', () => {
		const entries = [
			notice(40),
			{ ...stop(PREFLIGHT, 30), preconditions: [LIVE_EVIDENCE, 'unplanned'] },
		]

		expect(causes_of(entries, PREFLIGHT)).toBe('live-evidence 1, unplanned (noticed) 1')
	})
})

// joshuafolkken/kit#4426: a review stop counts under each kind of blocking finding it listed, so the
// kind worth catching before the review is a number; a stop no finding decided counts under its cause.
describe('lane_stop_stats.table — the blocking finding kinds', () => {
	it('counts a review stop under every finding kind it named, beside an older one', () => {
		const finding = 'finding'
		const bug_risk = 'bug-risks:medium'
		const entries = [
			{ ...stop(REVIEW, 30), cause: finding, findings: [bug_risk, 'tests:medium'] },
			{ ...stop(REVIEW, 20), cause: finding, findings: [bug_risk] },
			{ ...stop(REVIEW, 10), cause: finding },
		]

		expect(causes_of(entries, REVIEW)).toBe('bug-risks:medium 2, tests:medium 1, finding 1')
	})
})
