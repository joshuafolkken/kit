import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { run_headless_keys } from '#scripts/run/headless/run-headless-keys'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { describe, expect, it } from 'vitest'
import { delegation_policy } from './delegation-policy'
import { investigation_outcome } from './investigation-guard'
import { investigation_reads } from './investigation-reads'

// joshuafolkken/kit#9264: a kickoff child whose brief declares its investigation done is not sent to
// the investigator; every other session, another hand-off child included, is refused as before.

const { HANDOFF_CHILD_KEY, HANDOFF_INVESTIGATED_KEY } = run_headless_keys
const work = temporary_directory('suite')('investigation-guard-handoff-')
const { ms, target_turn_lines } = time_transcript_fixture
const NOW_MS = ms(59)

type Outcome = ReturnType<typeof investigation_outcome>

function outcome_under(name: string, environment: Record<string, string>): Outcome {
	const transcript_path = path.join(work, `${name}.jsonl`)
	const files = Array.from(
		{ length: delegation_policy.INVESTIGATION_FILE_THRESHOLD - 1 },
		(_unused, index) => `scripts/read-${String(index)}.ts`,
	)
	const payload = JSON.stringify({
		hook_event_name: 'PreToolUse',
		transcript_path,
		tool_name: 'Read',
		tool_input: { file_path: 'scripts/next.ts' },
	})

	writeFileSync(transcript_path, target_turn_lines(0, files).join('\n'))

	const context = hook_context_fixture.of(process.cwd(), environment)

	return investigation_outcome(payload, { now_ms: NOW_MS, context })
}

describe('investigation_outcome — a kickoff child handed an investigated brief', () => {
	it('stands down at the threshold', () => {
		const environment = { [HANDOFF_CHILD_KEY]: '1', [HANDOFF_INVESTIGATED_KEY]: '1' }

		const { reason, fault } = outcome_under('investigated', environment)

		expect({ reason, fault }).toEqual({ reason: undefined, fault: undefined })
	})

	it.each([
		['a hand-off child without the declaration', { [HANDOFF_CHILD_KEY]: '1' }],
		['a blanked mark', { [HANDOFF_INVESTIGATED_KEY]: '' }],
	])('still refuses %s', (label, environment) => {
		expect(outcome_under(label.replaceAll(' ', '-'), environment).reason).toBe(
			investigation_reads.REASON,
		)
	})
})
