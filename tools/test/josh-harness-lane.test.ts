import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { josh_harness } from './josh-harness'
import { josh_harness_fixture } from './josh-harness-fixture'

const { RECORD, SCENARIO_TIMEOUT_MS, ledger_at, recorded_at, recorded_text } = josh_harness_fixture

const environment = josh_harness_fixture.open_environments(['lane'])

josh_harness_fixture.describe_environment('lane', environment)

describe('josh harness — scenarios from past defects', () => {
	// joshuafolkken/kit#9509: the round records sit in the run state every lane shares, so neither
	// checkout's tracked ledger gains a line (#2919 had recorded them in the lane's ledger).
	it(
		'records a lane review round outside both checkouts’ tracked ledgers (#2919, #9509)',
		async () => {
			const lane = environment('lane')
			const result = await josh_harness.run(lane, [RECORD, '--issue', '2919'])

			expect(result.exit_code).toBe(0)
			expect(recorded_text(result.stdout)).toContain('#2919')
			expect(recorded_at(result.stdout).startsWith(lane.root)).toBe(false)
			expect(
				[lane.root, lane.primary].map((root) => existsSync(ledger_at(root, 2919))),
			).toStrictEqual([false, false])
		},
		SCENARIO_TIMEOUT_MS,
	)
})
