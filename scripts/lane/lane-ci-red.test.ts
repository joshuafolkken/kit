import { describe, expect, it } from 'vitest'
import { lane_ci_red } from './lane-ci-red'
import type { LedgerEntry } from './lane-ledger'
import { lane_stats_request } from './lane-stats-request'

// joshuafolkken/kit#9978: a followup check stop sorted by the failed check and the selection the
// issue's `test:related` run left to CI — selection, flaky or not-in-chain.

const MINUTE_MS = 60_000
const START = Date.parse('2026-12-12T00:00:00.000Z')
const UNIT = 'Unit Tests (2/6)'
const DEFERRED = 'a.test.ts'
const SELECTION = 'selection'
const FLAKY = 'flaky'
const NOT_IN_CHAIN = 'not-in-chain'
const SONAR = 'SonarQube'
const WINDOW = { since_ms: START, until_ms: START + 100 * MINUTE_MS }

function at(minute: number): string {
	return new Date(START + minute * MINUTE_MS).toISOString()
}

function stop(minute: number, issue: number, checks: Array<string> | undefined): LedgerEntry {
	return { kind: 'stop', at: at(minute), issue, reason: 'followup', cause: 'check', checks }
}

function related(minute: number, issue: number, deferred_files: Array<string>): LedgerEntry {
	return {
		kind: 'test-related',
		at: at(minute),
		issue,
		scope: 'related',
		changed: 3,
		synced: 0,
		since_map: 0,
		readers: 0,
		elapsed_ms: 0,
		deferred: deferred_files.length,
		deferred_files,
	}
}

describe('lane_ci_red.cause_of', () => {
	it.each([
		[UNIT, 2, SELECTION],
		[UNIT, 0, FLAKY],
		[UNIT, undefined, FLAKY],
		[SONAR, 5, NOT_IN_CHAIN],
		['Checks', undefined, NOT_IN_CHAIN],
	])('sorts %s with %s deferred as %s', (check, deferred, expected) => {
		expect(lane_ci_red.cause_of(check, deferred)).toBe(expected)
	})
})

describe('lane_ci_red.classify', () => {
	it('joins a stop to its issue’s last test:related run before the stop', () => {
		const entries = [related(1, 7, [DEFERRED]), related(2, 7, []), stop(3, 7, [UNIT])]

		expect(lane_ci_red.classify(entries, WINDOW)).toStrictEqual([
			{ issue: 7, at: at(3), check: UNIT, cause: 'flaky', deferred: 0 },
		])
	})

	it('counts a stop that named two checks once under each', () => {
		const entries = [related(1, 7, [DEFERRED]), stop(3, 7, [UNIT, SONAR])]

		expect(lane_ci_red.classify(entries, WINDOW).map((row) => row.cause)).toStrictEqual([
			SELECTION,
			NOT_IN_CHAIN,
		])
	})

	it('leaves deferred undefined for an issue that ran no test:related', () => {
		const [row] = lane_ci_red.classify([stop(3, 8, undefined)], WINDOW)

		expect(row).toMatchObject({ check: 'none named', cause: 'unnamed', deferred: undefined })
	})

	it('ignores stops outside the window and stops of another cause', () => {
		const other: LedgerEntry = {
			kind: 'stop',
			at: at(3),
			issue: 7,
			reason: 'followup',
			cause: 'failed',
			checks: [SONAR],
		}
		const old = stop(-50, 7, [SONAR])

		expect(lane_ci_red.classify([other, old], WINDOW)).toStrictEqual([])
	})
})

describe('lane_ci_red.table', () => {
	it('prints the cause counts, each cause’s issues, then every stop', () => {
		const entries = [related(1, 7, [DEFERRED]), stop(3, 7, [UNIT]), stop(4, 9, [SONAR])]
		const text = lane_ci_red.table(entries, WINDOW)

		expect(text).toContain('| selection | 1 | #7 |')
		expect(text).toContain('| flaky | 0 |')
		expect(text).toContain('| not-in-chain | 1 | #9 |')
		expect(text).toContain('| Unit Tests (2/6) | selection | 1 |')
		expect(text).toContain('| SonarQube | not-in-chain | no test:related run |')
	})
})

describe('lane_stats_request --red', () => {
	it('reads --red as the ci-red table', () => {
		expect(lane_stats_request.stats_request(['--period', '7', '--red'])?.is_ci_red).toBe(true)
	})

	it.each([['--pairs'], ['--sinks'], ['--limit', '4']])(
		'refuses --ci-red beside %s',
		(...flags) => {
			expect(
				lane_stats_request.stats_request(['--period', '7', '--ci-red', ...flags]),
			).toBeUndefined()
		},
	)
})
