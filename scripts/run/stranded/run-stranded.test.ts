import { run_carry, type CarryRead, type RunCarry } from '#scripts/run/carry/run-carry'
import type { RunWake } from '#scripts/run/wake/run-wake'
import { describe, expect, it } from 'vitest'
import { run_stranded, type StrandedInput } from './run-stranded'

const NONE = 0
const A_PID = 4242
const STARTED_AT = '2026-09-22T09:19:34.569Z'
const OWNER_START = 'Tue Sep 22 10:33:08 2026'

function carry(overrides: Partial<RunCarry>): RunCarry {
	return {
		invocation: 'backlogrun',
		started_at: STARTED_AT,
		merged: NONE,
		filed: NONE,
		cuts: NONE,
		failures: NONE,
		outages: NONE,
		is_handed_off: true,
		owner_pid: A_PID,
		owner_start: OWNER_START,
		...overrides,
	}
}

function carried(overrides: Partial<RunCarry> = {}): CarryRead {
	return { kind: 'carried', carry: carry(overrides) }
}

function input(overrides: Partial<StrandedInput>): StrandedInput {
	return { read: carried(), is_owner_live: false, supervisor: run_stranded.GONE, ...overrides }
}

function wake(): RunWake {
	return {
		invocation: 'backlogrun',
		started_at: STARTED_AT,
		pid: A_PID,
		process_start: OWNER_START,
		woke: NONE,
	}
}

describe('run_stranded.is_stranded', () => {
	// AC7 — the four acceptance cases: all three conditions hold, the owner is alive, the successor has
	// claimed, and the record is unreadable.
	it('is stranded when handed off, the owner is gone, and no supervisor is watching', () => {
		expect(run_stranded.is_stranded(input({}))).toBe(true)
	})

	it('is not stranded when the owner is still alive', () => {
		expect(run_stranded.is_stranded(input({ is_owner_live: true }))).toBe(false)
	})

	// `adopt_carry` spends the hand-off and rewrites the owner, so a claimed budget reads as a live owner.
	it('is not stranded when a successor has claimed the handed-off budget', () => {
		const claimed = input({ read: carried({ is_handed_off: false }), is_owner_live: true })

		expect(run_stranded.is_stranded(claimed)).toBe(false)
	})

	// joshuafolkken/kit#3687: a record no longer expires, so an owner that died without a cut leaves a
	// run nothing else reports — the stall check is not asked about a gone driver.
	it('is stranded when the owner died without handing off', () => {
		const crashed = input({ read: carried({ is_handed_off: false }) })

		expect(run_stranded.is_stranded(crashed)).toBe(true)
	})

	it('is not stranded when the record names no owner and no hand-off', () => {
		const unowned = input({ read: carried({ is_handed_off: false, owner_pid: undefined }) })

		expect(run_stranded.is_stranded(unowned)).toBe(false)
	})

	it('is not stranded when the carry record could not be read', () => {
		expect(run_stranded.is_stranded(input({ read: { kind: 'unreadable' } }))).toBe(false)
	})

	// A supervisor whose liveness cannot be established counts as watching — the safe direction, so a
	// strand is never reported on an unprovable supervisor.
	it('is not stranded when the supervisor liveness is unknown', () => {
		expect(run_stranded.is_stranded(input({ supervisor: run_stranded.UNKNOWN }))).toBe(false)
	})
})

describe('run_stranded.supervisor_liveness', () => {
	// AC8 — the three answers a liveness probe gives: alive, gone, and a record the platform cannot read.
	it('is live when the supervisor process is running', () => {
		expect(run_stranded.supervisor_liveness(wake(), () => true)).toBe(run_stranded.LIVE)
	})

	it('is gone when the supervisor process has died', () => {
		expect(run_stranded.supervisor_liveness(wake(), () => false)).toBe(run_stranded.GONE)
	})

	it('is unknown when the platform cannot read the supervisor’s start token', () => {
		expect(run_stranded.supervisor_liveness(wake(), () => undefined)).toBe(run_stranded.UNKNOWN)
	})

	// No wake record at all is `gone`: `run:wake --list` reported `none` in the run this fixes, and
	// nothing watching is exactly the state a strand needs.
	it('is gone when there is no supervisor record at all', () => {
		expect(run_stranded.supervisor_liveness(undefined, () => true)).toBe(run_stranded.GONE)
	})
})

// The frame and the carry summary inside it follow the session language.
describe('run_stranded.describe', () => {
	it('frames the carry summary in English by default and for en', () => {
		const record = carry({})
		const summary = run_carry.describe_carry(record)
		const english = `Run stranded — ${summary}. The owner is gone, no successor holds the budget, and no supervisor is watching.`

		expect(run_stranded.describe(record)).toBe(english)
		expect(run_stranded.describe(record, 'en')).toBe(english)
	})

	it('frames the Japanese summary in Japanese for ja', () => {
		const record = carry({ done: [1, 2] })

		expect(run_stranded.describe(record, 'ja')).toBe(
			`ランが取り残された — backlogrun（開始 ${STARTED_AT}）: マージ 0、起票 0、連続失敗 0、連続障害 0、通過したカット 0、完了した Issue 1, 2。所有者は不在で、予算を引き継いだ後継も、見張る supervisor もいない。`,
		)
	})
})

describe('run_carry.describe_carry — the session language', () => {
	it('keeps English by default and for en, as stdout reads it', () => {
		const record = carry({ done: [1, 2] })
		const english = `backlogrun started ${STARTED_AT}; 0 merged, 0 filed, 0 failed in a row, 0 outage(s) in a row, 0 cut(s) crossed, issues 1, 2 done`

		expect(run_carry.describe_carry(record)).toBe(english)
		expect(run_carry.describe_carry(record, 'en')).toBe(english)
	})

	it('writes the summary in Japanese for ja', () => {
		expect(run_carry.describe_carry(carry({}), 'ja')).toBe(
			`backlogrun（開始 ${STARTED_AT}）: マージ 0、起票 0、連続失敗 0、連続障害 0、通過したカット 0`,
		)
	})
})
