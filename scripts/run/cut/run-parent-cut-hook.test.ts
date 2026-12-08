import path from 'node:path'
import { context_cut_payback } from '#scripts/cost-runtime/context-cut-payback'
import type { CostVerdict } from '#scripts/cost-runtime/cost-cli'
import { cost_verdict } from '#scripts/cost-runtime/cost-verdict'
import { run_carry, type RunCarry } from '#scripts/run/carry/run-carry'
import { run_handoff_lanes } from '#scripts/run/handoff-lanes/run-handoff-lanes'
import { run_headless } from '#scripts/run/headless/run-headless'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_parent_cut_hook, type ParentCutState } from './run-parent-cut-hook'

const make_directory = temporary_directory()

// joshuafolkken/kit#2947: a `backlogrun` parent past the shared threshold is steered to the hand-off at
// its next call, not only at a merge.

function carry(overrides: Partial<RunCarry> = {}): RunCarry {
	return {
		invocation: 'backlogrun',
		started_at: '2026-10-02T08:00:00.000Z',
		merged: 0,
		filed: 0,
		cuts: 0,
		failures: 0,
		outages: 0,
		...overrides,
	}
}

function state(record: RunCarry | undefined, verdict: CostVerdict): ParentCutState {
	return { carry: async (): Promise<RunCarry | undefined> => record, verdict: () => verdict }
}

const CONTEXT_CUT_THRESHOLD = context_cut_payback.break_even_context(undefined)

// A driving parent priced through the real verdict on a per-request billed-input sequence.
function priced_on(billed: ReadonlyArray<number>): ParentCutState {
	const measurement = { billed_input_per_request: billed }

	return {
		carry: async (): Promise<RunCarry> => carry(),
		verdict: (): CostVerdict => cost_verdict.classify(measurement, CONTEXT_CUT_THRESHOLD),
	}
}

// A payload naming a transcript in a fresh directory, carrying the Bash command it asks to run.
function fresh_payload(command = 'ls'): string {
	const directory = make_directory('parent-cut-')

	return JSON.stringify({
		transcript_path: path.join(directory, 'session.jsonl'),
		tool_name: 'Bash',
		tool_input: { command },
	})
}

async function reason_once(
	record: RunCarry | undefined,
	verdict: CostVerdict,
): Promise<string | undefined> {
	return await run_parent_cut_hook.parent_cut_reason(fresh_payload(), state(record, verdict))
}

// A gate run inside a headless lane inherits the mark, which exempts the cut cap
// (`run_headless.is_cut_capped`); every case here is an attached parent.
beforeEach(() => {
	vi.stubEnv(run_headless.HEADLESS_ENV_KEY, '')
})

afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

// joshuafolkken/kit#6683: a daemon answers calls from many launchers, so the carry record is read under
// the call's own environment and process ancestry, never the answering process's.
describe('run_parent_cut_hook.current_state', () => {
	it("reads the carry record under the call's environment and ancestry", async () => {
		const driving_carry = vi.spyOn(run_headless, 'driving_carry').mockResolvedValue(undefined)
		const context = hook_context_fixture.of('/call', { CALL_ONLY: '1' })

		await run_parent_cut_hook.current_state(context).carry()

		expect(driving_carry).toHaveBeenCalledWith(context.env, context.ancestry)
	})
})

describe('run_parent_cut_hook.parent_cut_reason — who is refused', () => {
	it('refuses the driving parent whose verdict is over', async () => {
		const record = carry()

		expect(await reason_once(record, 'over')).toBe(run_parent_cut_hook.PARENT_CUT_REASON)
	})

	it('lets an under or unmeasurable parent through', async () => {
		const record = carry()

		expect(await reason_once(record, 'under')).toBeUndefined()
		expect(await reason_once(record, 'unmeasurable')).toBeUndefined()
	})

	it('lets a session that drives no record through — a lane child, a person, a handed-off parent', async () => {
		expect(await reason_once(undefined, 'over')).toBeUndefined()
	})

	it('lets a parent at the cut cap through, since it has no cut left to take', async () => {
		const capped = carry({ cuts: run_carry.MAX_CUTS })

		expect(await reason_once(capped, 'over')).toBeUndefined()
	})

	it('is off when its switch is disabled', async () => {
		vi.stubEnv(run_parent_cut_hook.SWITCH_ENV_KEY, '0')
		const record = carry()

		expect(await reason_once(record, 'over')).toBeUndefined()
	})

	it('reads its switch from JOSH_PARENT_CUT_GUARD', async () => {
		vi.stubEnv('JOSH_PARENT_CUT_GUARD', 'off')

		expect(run_parent_cut_hook.SWITCH_ENV_KEY).toBe('JOSH_PARENT_CUT_GUARD')
		expect(await reason_once(carry(), 'over')).toBeUndefined()
	})

	it('lets a payload with no transcript through', async () => {
		const reason = await run_parent_cut_hook.parent_cut_reason('{}', state(carry(), 'over'))

		expect(reason).toBeUndefined()
	})
})

describe('run_parent_cut_hook.parent_cut_reason — a delegated unit', () => {
	it("lets a unit's call through, though it names the parent's transcript", async () => {
		const parent = JSON.parse(fresh_payload()) as Record<string, unknown>
		const unit_call = JSON.stringify({ ...parent, agent_id: 'unit-1' })

		const reason = await run_parent_cut_hook.parent_cut_reason(unit_call, state(carry(), 'over'))

		expect(reason).toBeUndefined()
	})
})

// joshuafolkken/kit#9041: the hand-off procedure is passed by command name, with no clock — a refusal
// opens no window other calls slip through, and a parent that could not cut is never wedged.
describe('run_parent_cut_hook.parent_cut_reason — the hand-off passes by name', () => {
	const over = state(carry(), 'over')

	it('refuses every call that is not the hand-off, again and again', async () => {
		const payload = fresh_payload('pnpm josh lane:open 9000')

		expect(await run_parent_cut_hook.parent_cut_reason(payload, over)).toBe(
			run_parent_cut_hook.PARENT_CUT_REASON,
		)
		expect(await run_parent_cut_hook.parent_cut_reason(payload, over)).toBe(
			run_parent_cut_hook.PARENT_CUT_REASON,
		)
	})

	it.each([
		'pnpm josh run:handoff-lanes',
		'pnpm josh run:carry --cut',
		'pnpm josh run:board --chat',
		'pnpm josh run:report --handoff',
		'pnpm josh lane:output 9000 /tmp/out.log',
		'pnpm josh lane:prune',
	])('passes the hand-off command `%s` however often it is called', async (command) => {
		const payload = fresh_payload(command)

		expect(await run_parent_cut_hook.parent_cut_reason(payload, over)).toBeUndefined()
		expect(await run_parent_cut_hook.parent_cut_reason(payload, over)).toBeUndefined()
	})

	it('refuses a chain that smuggles another command behind a hand-off command', async () => {
		const payload = fresh_payload('pnpm josh run:handoff-lanes && pnpm josh lane:open 9000')

		expect(await run_parent_cut_hook.parent_cut_reason(payload, over)).toBe(
			run_parent_cut_hook.PARENT_CUT_REASON,
		)
	})
})

describe('run_parent_cut_hook.parent_cut_reason — the hand-off names are single-sourced', () => {
	const over = state(carry(), 'over')

	it('passes every command the hand-off procedure runs or names', async () => {
		for (const name of run_handoff_lanes.HANDOFF_COMMANDS) {
			const payload = fresh_payload(`pnpm josh ${name}`)

			// eslint-disable-next-line no-await-in-loop -- each name is one call against the same state
			expect(await run_parent_cut_hook.parent_cut_reason(payload, over)).toBeUndefined()
		}
	})

	it('refuses a call that is no command, such as a read of a doc', async () => {
		const parent = JSON.parse(fresh_payload()) as Record<string, unknown>
		const read = JSON.stringify({
			...parent,
			tool_name: 'Read',
			tool_input: { file_path: '/doc.md' },
		})

		expect(await run_parent_cut_hook.parent_cut_reason(read, over)).toBe(
			run_parent_cut_hook.PARENT_CUT_REASON,
		)
	})
})

// joshuafolkken/kit#3224: priced through the real verdict, the parent is refused at the first request
// past the threshold, not once a ten-request average that trails a growing context catches up.
describe('run_parent_cut_hook.parent_cut_reason — priced on the newest request', () => {
	const STEP = 1000
	const UNDER_STEPS = [3, 2, 1]
	const before_crossing = UNDER_STEPS.map((steps) => CONTEXT_CUT_THRESHOLD - steps * STEP)

	it('refuses at the request that crosses the threshold while the average is still under', async () => {
		const growing = [...before_crossing, CONTEXT_CUT_THRESHOLD + 1]
		const reason = await run_parent_cut_hook.parent_cut_reason(fresh_payload(), priced_on(growing))

		expect(reason).toBe(run_parent_cut_hook.PARENT_CUT_REASON)
	})

	it('lets the parent through while the newest request is under the threshold', async () => {
		const reason = await run_parent_cut_hook.parent_cut_reason(
			fresh_payload(),
			priced_on(before_crossing),
		)

		expect(reason).toBeUndefined()
	})
})

describe('run_parent_cut_hook.PARENT_CUT_REASON', () => {
	it('names the hand-off command and the procedure', () => {
		expect(run_parent_cut_hook.PARENT_CUT_REASON).toContain('(`pnpm josh run:handoff-lanes`,')
		expect(run_parent_cut_hook.PARENT_CUT_REASON).not.toContain('run:carry --cut')
		expect(run_parent_cut_hook.PARENT_CUT_REASON).toContain('backlogrun-progress.md')
	})

	// joshuafolkken/kit#5341: the threshold is priced at the session's model, so the reason names the
	// command that prices it rather than one number.
	it('names the threshold by its command rather than spelling a number', () => {
		expect(run_parent_cut_hook.PARENT_CUT_REASON).toContain('`pnpm josh cost --cut` threshold')
		expect(run_parent_cut_hook.PARENT_CUT_REASON).not.toMatch(/\d{3},\d{3}/u)
	})
})
