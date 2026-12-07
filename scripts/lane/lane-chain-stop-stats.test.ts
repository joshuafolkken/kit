import { MS_PER_MINUTE } from '#scripts/lib/timeouts'
import { describe, expect, it } from 'vitest'
import { lane_chain_stop_stats } from './lane-chain-stop-stats'
import type { LedgerEntry } from './lane-ledger'
import type { ChainRefusal, ChainStopCause } from './lane-ledger-schema-ship'
import { lane_stats } from './lane-stats'

// joshuafolkken/kit#7024: one ledger period reduces to a row per `run:chain` stop cause — how often
// the chain stopped there and how long until the next run on that issue started.

const NOW = Date.parse('2026-11-10T12:00:00.000Z')
const WINDOW = lane_stats.window_of(1, NOW)
const CHECK_RELATED = 'check:related'
const RUN_REVIEW = 'run:review'
const RUN_MINUTES = 4

interface Run {
	issue: number
	ended_before: number
	stage?: string
	reason?: 'exit' | 'hold'
	join?: boolean
	exit_code?: number
	refusal?: ChainRefusal
	cause?: ChainStopCause
}

function minutes_before_now(minutes: number): string {
	return new Date(NOW - minutes * MS_PER_MINUTE).toISOString()
}

// A run of `RUN_MINUTES` that ended `ended_before` minutes before now.
function chain(run: Run): LedgerEntry {
	const { ended_before, join = false, ...stop } = run

	return {
		kind: 'chain',
		at: minutes_before_now(ended_before),
		elapsed_ms: RUN_MINUTES * MS_PER_MINUTE,
		join,
		...stop,
	}
}

// A `josh ship` lap of `RUN_MINUTES` on `issue` that ended `ended_before` minutes before now.
function ship_lap(issue: number, ended_before: number): LedgerEntry {
	return {
		kind: 'ship-lap',
		at: minutes_before_now(ended_before),
		issue,
		stage: 'preflight',
		step: 'preflight',
		elapsed_ms: RUN_MINUTES * MS_PER_MINUTE,
	}
}

function rows_of(entries: ReadonlyArray<LedgerEntry>): Array<string> {
	return lane_chain_stop_stats.table(entries, WINDOW).split('\n').slice(2)
}

describe('lane_chain_stop_stats.table', () => {
	it('counts each cause and sums the minutes until the next run on the same issue started', () => {
		const entries = [
			chain({ issue: 1, ended_before: 60, stage: CHECK_RELATED, reason: 'exit' }),
			chain({ issue: 2, ended_before: 58, stage: CHECK_RELATED, reason: 'exit' }),
			chain({ issue: 1, ended_before: 44 }),
			chain({ issue: 2, ended_before: 30 }),
		]

		expect(rows_of(entries)).toStrictEqual([
			'| check:related (exit: exit-other) | 2 | 36.0 | 18.0 | 0 | no |',
		])
	})

	it('counts a stop no run followed as not re-run, kept out of the minutes', () => {
		const entries = [
			chain({ issue: 3, ended_before: 10, stage: RUN_REVIEW, reason: 'hold', join: true }),
		]

		expect(rows_of(entries)).toStrictEqual([
			'| run:review --join (hold: held) | 1 | not measured | not measured | 1 | no |',
		])
	})

	it('counts an exit no run followed as not re-run', () => {
		const entries = [
			chain({ issue: 4, ended_before: 30, stage: RUN_REVIEW, reason: 'exit', join: true }),
			ship_lap(5, 10),
		]

		expect(rows_of(entries)).toStrictEqual([
			'| run:review --join (exit: exit-other) | 1 | not measured | not measured | 1 | no |',
		])
	})
})

// joshuafolkken/kit#7580: a held review is settled and shipped, not re-chained, so the ship's first
// lap ends the wait as a later `run:chain` does.
describe('lane_chain_stop_stats.table — a ship goes on', () => {
	it('ends a hold at the first ship lap on its issue to start', () => {
		const entries = [
			chain({ issue: 6, ended_before: 40, stage: 'review:attest', reason: 'hold', join: true }),
			ship_lap(6, 26),
			ship_lap(6, 10),
		]

		expect(rows_of(entries)).toStrictEqual([
			'| review:attest --join (hold: held) | 1 | 10.0 | 10.0 | 0 | no |',
		])
	})

	it('ends a stop at a re-run that starts before the ship', () => {
		const entries = [
			chain({ issue: 7, ended_before: 50, stage: RUN_REVIEW, reason: 'exit', join: true }),
			chain({ issue: 7, ended_before: 40 }),
			ship_lap(7, 20),
		]

		expect(rows_of(entries)).toStrictEqual([
			'| run:review --join (exit: exit-other) | 1 | 6.0 | 6.0 | 0 | no |',
		])
	})
})

describe('lane_chain_stop_stats.table — row order', () => {
	it('leads with the cause that cost the most minutes', () => {
		const entries = [
			chain({ issue: 1, ended_before: 50, stage: RUN_REVIEW, reason: 'exit' }),
			chain({ issue: 1, ended_before: 40 }),
			chain({ issue: 2, ended_before: 50, stage: CHECK_RELATED, reason: 'exit' }),
			chain({ issue: 2, ended_before: 20 }),
		]

		expect(rows_of(entries).map((row) => row.split(' | ', 1)[0])).toStrictEqual([
			'| check:related (exit: exit-other)',
			'| run:review (exit: exit-other)',
		])
	})

	it('prints a none row when the period saw no stop', () => {
		expect(rows_of([chain({ issue: 1, ended_before: 5 })])).toStrictEqual([
			'| none | 0 | not measured | not measured | 0 | not measured |',
		])
	})
})

// joshuafolkken/kit#9492: every row names its cause and whether it is a hand-over by design.
describe('lane_chain_stop_stats.table — the cause', () => {
	it('splits one stage into a row per recorded cause and marks the hand-over', () => {
		const entries = [
			chain({ issue: 1, ended_before: 9, stage: RUN_REVIEW, reason: 'exit', cause: 'failed' }),
			chain({ issue: 2, ended_before: 8, stage: RUN_REVIEW, reason: 'exit', exit_code: 5 }),
		]

		expect(rows_of(entries)).toStrictEqual([
			'| run:review (exit: failed) | 1 | not measured | not measured | 1 | no |',
			'| run:review (exit: review-handover) | 1 | not measured | not measured | 1 | yes |',
		])
	})

	it('names an old line by its refusal and exit code', () => {
		const entries = [
			chain({
				issue: 3,
				ended_before: 9,
				stage: 'metrics-totals',
				reason: 'hold',
				exit_code: 0,
				refusal: 'metrics-growth',
			}),
			chain({ issue: 4, ended_before: 8, stage: CHECK_RELATED, reason: 'exit', exit_code: 1 }),
		]

		expect(rows_of(entries)).toStrictEqual([
			'| metrics-totals (hold: metrics-growth) | 1 | not measured | not measured | 1 | yes |',
			'| check:related (exit: failed) | 1 | not measured | not measured | 1 | no |',
		])
	})
})
