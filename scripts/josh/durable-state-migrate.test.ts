import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	statSync,
	truncateSync,
	utimesSync,
	writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { durable_state_cap } from './durable-state-cap'
import { durable_state_migrate } from './durable-state-migrate'

// joshuafolkken/kit#4743: the records a run left in `/tmp` are copied into the durable directory once,
// and a log the durable directory keeps forever is pruned once it has not been written for two weeks.

const TEST_PREFIX = 'josh-durable-state-migrate-test-'
const LANE_STATE_PREFIX = 'josh-lane-state-'
const PREFIXES = [LANE_STATE_PREFIX, 'josh-run-wake-log-']
const INVESTIGATION_PREFIX = 'josh-investigation-record-'
const DISPATCH_PREFIX = 'josh-lane-dispatch-'
const SHIP_RESULT_PREFIX = 'josh-ship-result-'
const CARRY_PREFIX = 'josh-run-carry-'
const LANE_PREFIXES = [...PREFIXES, DISPATCH_PREFIX, SHIP_RESULT_PREFIX, CARRY_PREFIX]
const LEGACY_TEXT = '{"state":"running"}'
const DURABLE_TEXT = '{"state":"ended"}'
const LANE_STATE_NAME = `${LANE_STATE_PREFIX}0123456789abcdef-4743.json`
const SHIP_PID_NAME = 'josh-ship-pid-0123456789abcdef.json'
const WAKE_LOG_NAME = 'josh-run-wake-log-0123456789abcdef.log'
const DAY_MS = 86_400_000
const NOW_MS = Date.parse('2026-10-25T00:00:00Z')
const STALE_DAYS = durable_state_migrate.LOG_RETENTION_DAYS + 1

const make_directory = temporary_directory('suite')
const scratch = make_directory(TEST_PREFIX)

function directory_of(name: string): string {
	const directory = path.join(scratch, name)

	mkdirSync(directory, { recursive: true })

	return directory
}

function write_aged(target: string, age_days: number): string {
	const seconds = (NOW_MS - age_days * DAY_MS) / 1000

	writeFileSync(target, LEGACY_TEXT, { mode: 0o600 })
	utimesSync(target, seconds, seconds)

	return target
}

describe('durable_state_migrate.is_record_name', () => {
	it.each([
		[LANE_STATE_NAME, true],
		[WAKE_LOG_NAME, true],
		[`${LANE_STATE_NAME}.lock`, false],
		[`${LANE_STATE_NAME}.123.tmp`, false],
		['josh-run-wake-0123456789abcdef.json', false],
	])('answers %s with %s', (name, expected) => {
		expect(durable_state_migrate.is_record_name(name, PREFIXES)).toBe(expected)
	})
})

describe('durable_state_migrate.copy_once', () => {
	// The review of #4743: a lane state only `/tmp` held was missing from the lanes the board listed,
	// and a lane on this code may have created the durable directory before the copy was owed.
	it('copies a temp-root-only lane state into an existing directory and keeps the original', () => {
		const from = directory_of('copy-from')
		const to = directory_of('copy-to')

		writeFileSync(path.join(from, LANE_STATE_NAME), LEGACY_TEXT, { mode: 0o600 })
		durable_state_migrate.copy_once(from, to, PREFIXES)

		expect(readFileSync(path.join(to, LANE_STATE_NAME), 'utf8')).toBe(LEGACY_TEXT)
		expect(existsSync(path.join(from, LANE_STATE_NAME))).toBe(true)
	})

	// The review of #4743: copying again brought back a record a run removed on purpose.
	it('does not copy a second time after the durable record is removed', () => {
		const from = directory_of('once-from')
		const to = directory_of('once-to')

		writeFileSync(path.join(from, LANE_STATE_NAME), LEGACY_TEXT, { mode: 0o600 })
		durable_state_migrate.copy_once(from, to, PREFIXES)
		rmSync(path.join(to, LANE_STATE_NAME))
		durable_state_migrate.copy_once(from, to, PREFIXES)

		expect(existsSync(path.join(to, LANE_STATE_NAME))).toBe(false)
	})

	it('never overwrites a record the durable directory already holds', () => {
		const from = directory_of('keep-from')
		const to = directory_of('keep-to')

		writeFileSync(path.join(from, LANE_STATE_NAME), LEGACY_TEXT, { mode: 0o600 })
		writeFileSync(path.join(to, LANE_STATE_NAME), DURABLE_TEXT, { mode: 0o600 })
		durable_state_migrate.copy_once(from, to, PREFIXES)

		expect(readFileSync(path.join(to, LANE_STATE_NAME), 'utf8')).toBe(DURABLE_TEXT)
	})
})

describe('durable_state_migrate.copy_once with names that are not records', () => {
	it('leaves out a lock and a name no record has', () => {
		const from = directory_of('skip-from')
		const to = directory_of('skip-to')

		writeFileSync(path.join(from, `${LANE_STATE_NAME}.lock`), '')
		writeFileSync(path.join(from, SHIP_PID_NAME), '')
		durable_state_migrate.copy_once(from, to, PREFIXES)

		expect(existsSync(path.join(to, `${LANE_STATE_NAME}.lock`))).toBe(false)
		expect(existsSync(path.join(to, SHIP_PID_NAME))).toBe(false)
	})
})

describe('durable_state_migrate.prune_stale_logs', () => {
	it('removes only a log older than the retention', () => {
		const directory = directory_of('prune')
		const stale_log = write_aged(path.join(directory, 'josh-run-wake-log-stale.log'), STALE_DAYS)
		const fresh_log = write_aged(path.join(directory, 'josh-run-wake-log-fresh.log'), 1)
		const stale_record = write_aged(path.join(directory, LANE_STATE_NAME), STALE_DAYS)

		durable_state_migrate.prune_stale_logs(directory, PREFIXES, NOW_MS)

		expect(existsSync(stale_log)).toBe(false)
		expect(existsSync(fresh_log)).toBe(true)
		expect(existsSync(stale_record)).toBe(true)
	})

	// joshuafolkken/kit#6153: an investigation record its issue's ship never removed does not live on.
	it('removes an investigation note older than the retention and keeps a fresh one', () => {
		const directory = directory_of('prune-note')
		const prefixes = [...PREFIXES, INVESTIGATION_PREFIX]
		const stale_note = write_aged(path.join(directory, `${INVESTIGATION_PREFIX}a-1.md`), STALE_DAYS)
		const fresh_note = write_aged(path.join(directory, `${INVESTIGATION_PREFIX}a-2.md`), 1)

		durable_state_migrate.prune_stale_logs(directory, prefixes, NOW_MS)

		expect(existsSync(stale_note)).toBe(false)
		expect(existsSync(fresh_note)).toBe(true)
	})
})

function write_state(directory: string, issue: string, state: string): void {
	const name = `${LANE_STATE_PREFIX}0123456789abcdef-${issue}.json`

	const record = { issue, state, changed_at: '2026-10-01T00:00:00Z', changed_by: 'lane:close' }

	writeFileSync(path.join(directory, name), JSON.stringify(record), { mode: 0o600 })
}

function dispatch_log(directory: string, issue: string): string {
	return write_aged(
		path.join(directory, `${DISPATCH_PREFIX}${issue}-0123456789abcdef.log`),
		STALE_DAYS,
	)
}

// joshuafolkken/kit#9358: a lane parked past the retention keeps its dispatch log.
describe('durable_state_migrate.prune_stale_logs — dispatch logs', () => {
	it('keeps an open lane’s stale dispatch log and removes an ended lane’s', () => {
		const directory = directory_of('prune-dispatch')

		write_state(directory, '11', 'paused')
		write_state(directory, '12', 'ended')

		const open_log = dispatch_log(directory, '11')
		const ended_log = dispatch_log(directory, '12')
		const unrecorded_log = dispatch_log(directory, '13')

		durable_state_migrate.prune_stale_logs(directory, LANE_PREFIXES, NOW_MS)

		expect(existsSync(open_log)).toBe(true)
		expect(existsSync(ended_log)).toBe(false)
		expect(existsSync(unrecorded_log)).toBe(false)
	})

	it('keeps the dispatch log of a lane whose record cannot be read', () => {
		const directory = directory_of('prune-unreadable')

		writeFileSync(path.join(directory, `${LANE_STATE_PREFIX}0123456789abcdef-14.json`), '{', {
			mode: 0o600,
		})

		const log = dispatch_log(directory, '14')

		durable_state_migrate.prune_stale_logs(directory, LANE_PREFIXES, NOW_MS)

		expect(existsSync(log)).toBe(true)
	})
})

describe('durable_state_migrate.prune_stale_logs — fresh dispatch logs', () => {
	it('keeps a fresh dispatch log without reading its lane record', () => {
		const directory = directory_of('prune-fresh-dispatch')
		const record = path.join(directory, `${LANE_STATE_PREFIX}0123456789abcdef-15.json`)

		mkdirSync(record)

		const log = write_aged(path.join(directory, `${DISPATCH_PREFIX}15-0123456789abcdef.log`), 1)

		durable_state_migrate.prune_stale_logs(directory, LANE_PREFIXES, NOW_MS)

		expect(existsSync(log)).toBe(true)
	})
})

describe('durable_state_migrate.prune_stale_logs — what it never removes', () => {
	it('keeps a lane record, a ship result and a state file however old', () => {
		const directory = directory_of('prune-kept')
		const kept = [
			`${LANE_STATE_PREFIX}0123456789abcdef-15.json`,
			`${SHIP_RESULT_PREFIX}0123456789abcdef.json`,
			`${CARRY_PREFIX}0123456789abcdef.json`,
		].map((name) => write_aged(path.join(directory, name), STALE_DAYS))

		durable_state_migrate.prune_stale_logs(directory, LANE_PREFIXES, NOW_MS)

		expect(kept.map((target) => existsSync(target))).toStrictEqual([true, true, true])
	})

	it('cuts a wake log past the size limit and keeps its previous generation', () => {
		const directory = directory_of('prune-wake')
		const target = path.join(directory, WAKE_LOG_NAME)

		writeFileSync(target, 'x', { mode: 0o600 })
		truncateSync(target, durable_state_cap.LIMIT_BYTES + 1)
		durable_state_migrate.prune_stale_logs(directory, LANE_PREFIXES, NOW_MS)

		expect(existsSync(durable_state_cap.previous_of(target))).toBe(true)
		expect(statSync(target).size).toBeLessThanOrEqual(durable_state_cap.KEPT_TAIL_BYTES)
	})
})
