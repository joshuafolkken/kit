import { existsSync, mkdirSync, statSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { durable_state_cap } from './durable-state-cap'
import { durable_state_prune } from './durable-state-prune'
import { durable_state_root } from './durable-state-root'

// joshuafolkken/kit#4743, #9358, #9375, #9388: a record the durable directory would keep for ever is removed
// once it has not been written for its retention, and a log its owner keeps writing is cut at a size.

const TEST_PREFIX = 'josh-durable-state-prune-test-'
const {
	CARRY,
	HANDOFF_CHILD,
	HANDOFF_LEDGER,
	INVESTIGATION,
	LANE_DISPATCH,
	LANE_ENDED,
	LANE_STATE,
} = durable_state_root.PREFIX
const { LANE_PLAN, REVIEW_RECORD, SHIP_RESULT, WAKE_LOG } = durable_state_root.PREFIX
const PREFIXES: ReadonlyArray<string> = Object.values(durable_state_root.PREFIX)
const KEY = '0123456789abcdef'
const RUNNING_TEXT = '{"state":"running"}'
const DAY_MS = 86_400_000
const NOW_MS = Date.parse('2026-10-25T00:00:00Z')
const STALE_DAYS = durable_state_prune.LOG_RETENTION_DAYS + 1
const STALE_ENDED_DAYS = durable_state_prune.ENDED_LANE_RETENTION_DAYS + 1
const FRESH_DAYS = 1

const make_directory = temporary_directory('suite')
const scratch = make_directory(TEST_PREFIX)

function directory_of(name: string): string {
	const directory = path.join(scratch, name)

	mkdirSync(directory, { recursive: true })

	return directory
}

function write_aged(target: string, age_days: number, text = RUNNING_TEXT): string {
	const seconds = (NOW_MS - age_days * DAY_MS) / 1000

	writeFileSync(target, text, { mode: 0o600 })
	utimesSync(target, seconds, seconds)

	return target
}

function write_state(directory: string, issue: string, state: string, age_days: number): string {
	const record = { issue, state, changed_at: '2026-10-01T00:00:00Z', changed_by: 'lane:close' }
	const target = path.join(directory, `${LANE_STATE}${KEY}-${issue}.json`)

	return write_aged(target, age_days, JSON.stringify(record))
}

function dispatch_log(directory: string, issue: string, age_days = STALE_DAYS): string {
	return write_aged(path.join(directory, `${LANE_DISPATCH}${issue}-${KEY}.log`), age_days)
}

function prune(directory: string): void {
	durable_state_prune.prune_stale(directory, PREFIXES, NOW_MS)
}

function exist(targets: ReadonlyArray<string>): ReadonlyArray<boolean> {
	return targets.map((target) => existsSync(target))
}

describe('durable_state_prune.prune_stale — logs and notes', () => {
	it('removes only a log older than the retention', () => {
		const directory = directory_of('prune')
		const stale_log = write_aged(path.join(directory, `${WAKE_LOG}stale.log`), STALE_DAYS)
		const fresh_log = write_aged(path.join(directory, `${WAKE_LOG}fresh.log`), FRESH_DAYS)

		prune(directory)

		expect(exist([stale_log, fresh_log])).toStrictEqual([false, true])
	})

	// joshuafolkken/kit#6153: an investigation record its issue's ship never removed does not live on.
	it('removes an investigation note older than the retention and keeps a fresh one', () => {
		const directory = directory_of('prune-note')
		const stale_note = write_aged(path.join(directory, `${INVESTIGATION}a-1.md`), STALE_DAYS)
		const fresh_note = write_aged(path.join(directory, `${INVESTIGATION}a-2.md`), FRESH_DAYS)

		prune(directory)

		expect(exist([stale_note, fresh_note])).toStrictEqual([false, true])
	})

	// joshuafolkken/kit#9509: a review round record outlives the log retention and goes after 90 days.
	it('keeps a review record past the log retention and removes one past its own', () => {
		const directory = directory_of('prune-review')
		const kept = write_aged(path.join(directory, `${REVIEW_RECORD}1.md`), STALE_DAYS)
		const stale = write_aged(
			path.join(directory, `${REVIEW_RECORD}2.md`),
			durable_state_prune.REVIEW_RECORD_RETENTION_DAYS + 1,
		)

		prune(directory)

		expect(exist([kept, stale])).toStrictEqual([true, false])
	})
})

// joshuafolkken/kit#9358: a lane parked past the retention keeps its dispatch log.
describe('durable_state_prune.prune_stale — dispatch logs', () => {
	it('keeps an open lane’s stale dispatch log and removes an ended lane’s', () => {
		const directory = directory_of('prune-dispatch')

		write_state(directory, '11', 'paused', FRESH_DAYS)
		write_state(directory, '12', 'ended', FRESH_DAYS)

		const logs = ['11', '12', '13'].map((issue) => dispatch_log(directory, issue))

		prune(directory)

		expect(exist(logs)).toStrictEqual([true, false, false])
	})

	it('keeps the dispatch log of a lane whose record cannot be read', () => {
		const directory = directory_of('prune-unreadable')

		write_aged(path.join(directory, `${LANE_STATE}${KEY}-14.json`), FRESH_DAYS, '{')

		const log = dispatch_log(directory, '14')

		prune(directory)

		expect(existsSync(log)).toBe(true)
	})

	it('keeps a fresh dispatch log without reading its lane record', () => {
		const directory = directory_of('prune-fresh-dispatch')

		mkdirSync(path.join(directory, `${LANE_STATE}${KEY}-15.json`))

		const log = dispatch_log(directory, '15', FRESH_DAYS)

		prune(directory)

		expect(existsSync(log)).toBe(true)
	})
})

describe('durable_state_prune.prune_stale — what it never removes', () => {
	it('keeps an unended lane record and a state file however old', () => {
		const directory = directory_of('prune-kept')
		const kept = [`${LANE_STATE}${KEY}-15.json`, `${CARRY}${KEY}.json`]
		const targets = kept.map((name) => write_aged(path.join(directory, name), STALE_ENDED_DAYS))

		prune(directory)

		expect(exist(targets)).toStrictEqual([true, true])
	})

	it('cuts a wake log past the size limit and keeps its previous generation', () => {
		const directory = directory_of('prune-wake')
		const target = path.join(directory, `${WAKE_LOG}${KEY}.log`)

		writeFileSync(target, 'x', { mode: 0o600 })
		truncateSync(target, durable_state_cap.LIMIT_BYTES + 1)
		prune(directory)

		expect(existsSync(durable_state_cap.previous_of(target))).toBe(true)
		expect(statSync(target).size).toBeLessThanOrEqual(durable_state_cap.KEPT_TAIL_BYTES)
	})
})

// joshuafolkken/kit#9375: the hand-off ledger is pruned by age and cut at a size like the wake log.
describe('durable_state_prune.prune_stale — the hand-off ledger', () => {
	it('removes a stale ledger and keeps a fresh one', () => {
		const directory = directory_of('prune-ledger-age')
		const stale = write_aged(path.join(directory, `${HANDOFF_LEDGER}stale.tsv`), STALE_DAYS)
		const fresh = write_aged(path.join(directory, `${HANDOFF_LEDGER}fresh.tsv`), FRESH_DAYS)

		prune(directory)

		expect(exist([stale, fresh])).toStrictEqual([false, true])
	})

	it('cuts a ledger past the size limit and keeps its previous generation', () => {
		const directory = directory_of('prune-ledger-size')
		const target = path.join(directory, `${HANDOFF_LEDGER}${KEY}.tsv`)

		writeFileSync(target, 'x', { mode: 0o600 })
		truncateSync(target, durable_state_cap.LIMIT_BYTES + 1)
		prune(directory)

		expect(existsSync(path.join(directory, `${HANDOFF_LEDGER}${KEY}-previous.tsv`))).toBe(true)
		expect(statSync(target).size).toBeLessThanOrEqual(durable_state_cap.KEPT_TAIL_BYTES)
	})
})

// joshuafolkken/kit#9375: an ended lane's state goes once unwritten past the `lane:stats` window.
describe('durable_state_prune.prune_stale — lane states', () => {
	it('removes only an ended lane state past its retention', () => {
		const directory = directory_of('prune-lane-state')
		const targets = [
			write_state(directory, '21', 'ended', STALE_ENDED_DAYS),
			write_state(directory, '22', 'ended', STALE_DAYS),
			write_state(directory, '23', 'paused', STALE_ENDED_DAYS),
			write_aged(path.join(directory, `${LANE_STATE}${KEY}-24.json`), STALE_ENDED_DAYS, '{'),
		]

		prune(directory)

		expect(exist(targets)).toStrictEqual([false, true, true, true])
	})
})

describe('durable_state_prune.prune_stale — ended stamps and hand-off children', () => {
	it('removes a stale lane-ended stamp and keeps a fresh one', () => {
		const directory = directory_of('prune-lane-ended')
		const stale = write_aged(path.join(directory, `${LANE_ENDED}stale.json`), STALE_DAYS)
		const fresh = write_aged(path.join(directory, `${LANE_ENDED}fresh.json`), FRESH_DAYS)

		prune(directory)

		expect(exist([stale, fresh])).toStrictEqual([false, true])
	})

	it('removes a stale hand-off child list unless its lane is open', () => {
		const directory = directory_of('prune-handoff-child')

		write_state(directory, '32', 'paused', FRESH_DAYS)

		const targets = [
			write_aged(path.join(directory, `${HANDOFF_CHILD}${KEY}-31.json`), STALE_DAYS),
			write_aged(path.join(directory, `${HANDOFF_CHILD}${KEY}-32.json`), STALE_DAYS),
			write_aged(path.join(directory, `${HANDOFF_CHILD}${KEY}-33.json`), FRESH_DAYS),
		]

		prune(directory)

		expect(exist(targets)).toStrictEqual([false, true, true])
	})
})

// joshuafolkken/kit#9388: a launched ship's result and a yielded lane's plan had no remover.
describe('durable_state_prune.prune_stale — ship results and lane plans', () => {
	it('removes a stale ship result unless its lane is open, and keeps a fresh one', () => {
		const directory = directory_of('prune-ship-result')

		write_state(directory, '42', 'running', FRESH_DAYS)

		const targets = [
			write_aged(path.join(directory, `${SHIP_RESULT}41-${KEY}.json`), STALE_DAYS),
			write_aged(path.join(directory, `${SHIP_RESULT}42-${KEY}.json`), STALE_DAYS),
			write_aged(path.join(directory, `${SHIP_RESULT}43-${KEY}.json`), FRESH_DAYS),
		]

		prune(directory)

		expect(exist(targets)).toStrictEqual([false, true, true])
	})

	it('removes a lane plan past the ended-lane retention unless its lane is open', () => {
		const directory = directory_of('prune-lane-plan')

		write_state(directory, '52', 'paused', FRESH_DAYS)

		const targets = [
			write_aged(path.join(directory, `${LANE_PLAN}${KEY}-51.json`), STALE_ENDED_DAYS),
			write_aged(path.join(directory, `${LANE_PLAN}${KEY}-52.json`), STALE_ENDED_DAYS),
			write_aged(path.join(directory, `${LANE_PLAN}${KEY}-53.json`), STALE_DAYS),
		]

		prune(directory)

		expect(exist(targets)).toStrictEqual([false, true, true])
	})
})
