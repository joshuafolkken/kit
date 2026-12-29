import { readFileSync } from 'node:fs'
import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { stop_rules } from '#scripts/rules/stop-rules'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hook_ledger } from './hook-ledger'
import { stop_actions } from './stop-actions'
import { stop_guard, write_stop_decision } from './stop-guard'
import { stop_guard_fixture } from './stop-guard-fixture'

interface HookSettings {
	hooks: { Stop: Array<{ hooks: Array<{ timeout: number }> }> }
}

// joshuafolkken/kit#6587: the stop hook hands the ledger the reason its written envelope blocks with —
// a stop held by a failed action as much as one refused outright.

const { UNREAD_TRANSCRIPT, quiet_world } = stop_guard_fixture
const PAYLOAD = JSON.stringify({ transcript_path: UNREAD_TRANSCRIPT })
const HOOK = 'stop-guard'

afterEach(() => {
	vi.restoreAllMocks()
})

async function recorded_on(envelope: string | undefined): Promise<Array<unknown>> {
	quiet_world()
	vi.spyOn(stop_actions, 'envelope_of').mockResolvedValue(envelope)
	vi.spyOn(process.stdout, 'write').mockReturnValue(true)
	const record = vi.spyOn(hook_ledger, 'record_reason').mockResolvedValue(undefined)

	await write_stop_decision(PAYLOAD)

	return record.mock.calls.map((call) => call.slice(0, 2))
}

describe('write_stop_decision — the hook ledger', () => {
	it('records the reason a stop held by a failed notify blocks with', async () => {
		const held = stop_rules.block_envelope(stop_rules.STOP_NOTIFY_REASON, 'en')

		expect(await recorded_on(held)).toEqual([
			[HOOK, expect.stringContaining(stop_rules.STOP_NOTIFY_REASON)],
		])
	})

	it('records no reason for a notice that holds nothing', async () => {
		expect(await recorded_on(stop_rules.notice_envelope('sent'))).toEqual([[HOOK, undefined]])
	})

	it('records nothing for an ordinary stop that writes nothing', async () => {
		expect(await recorded_on(undefined)).toEqual([])
	})
})

// joshuafolkken/kit#10050: a stop the harness kills at its timeout passes unjudged, so the hook records
// the overrun itself, short of the kill.
describe('write_stop_decision — the overrun notice', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		vi.spyOn(process, 'uptime').mockReturnValue(0)
		vi.spyOn(process.stderr, 'write').mockReturnValue(true)
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	it('records a notice once the decision runs past the deadline', async () => {
		quiet_world()
		vi.spyOn(stop_actions, 'envelope_of').mockReturnValue(new Promise<undefined>(vi.fn()))
		const record = vi.spyOn(hook_ledger, 'record_reason').mockResolvedValue(undefined)

		void write_stop_decision(PAYLOAD)
		await vi.advanceTimersByTimeAsync(stop_guard.OVERRUN_DEADLINE_MS)

		expect(record).toHaveBeenCalledWith(HOOK, stop_guard.OVERRUN_NOTICE, PAYLOAD, {
			is_notice: true,
		})
	})

	it('records no notice when the stop is decided in time', async () => {
		const calls = await recorded_on(undefined)

		await vi.advanceTimersByTimeAsync(stop_guard.OVERRUN_DEADLINE_MS)

		expect(calls).toEqual([])
		expect(hook_ledger.record_reason).not.toHaveBeenCalled()
	})

	it('sets the deadline short of the Stop hook timeout in the settings', () => {
		const settings = JSON.parse(readFileSync('.claude/settings.json', 'utf8')) as HookSettings
		const timeouts = settings.hooks.Stop.flatMap((entry) => entry.hooks.map((hook) => hook.timeout))

		expect(Math.min(...timeouts) * MS_PER_SECOND).toBeGreaterThan(stop_guard.OVERRUN_DEADLINE_MS)
	})
})
