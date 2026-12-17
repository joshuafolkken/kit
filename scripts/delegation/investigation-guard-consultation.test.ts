import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_consultation_model } from '#scripts/agent/agent-consultation-model'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { describe, expect, it } from 'vitest'
import { delegation_policy } from './delegation-policy'
import { investigation_outcome } from './investigation-guard'
import { investigation_reads } from './investigation-reads'

// The consultation main line, which `consultation-investigation` already governs, is not counted: that
// rule tells it narrow checks stay in the main line, which never edits. A session that rule leaves
// silent — a cheaper or unnamed model, a delegated unit — keeps the count.

const work = temporary_directory('suite')('investigation-guard-consultation-')
const { ms, target_turn_lines } = time_transcript_fixture
const NOW_MS = ms(59)

type Outcome = ReturnType<typeof investigation_outcome>

function outcome_on(name: string, fields: Record<string, string>): Outcome {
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
		...fields,
	})

	writeFileSync(transcript_path, target_turn_lines(0, files).join('\n'))

	const context = hook_context_fixture.of(process.cwd(), {})

	return investigation_outcome(payload, { now_ms: NOW_MS, context })
}

describe('investigation_outcome — the consultation main line', () => {
	it.each([agent_consultation_model.CONSULTATION_MAIN_MODEL, 'claude-fable-5-2', 'gpt-6.1-astra'])(
		'stands down at the threshold on %s',
		(model) => {
			const { reason, fault } = outcome_on(`main-${model}`, { model })

			expect({ reason, fault }).toEqual({ reason: undefined, fault: undefined })
		},
	)

	it.each([
		['a main line on the investigation rate', { model: 'claude-sonnet-5-0' }],
		['a main line with no model named', {}],
		[
			'a delegated unit on Opus',
			{ model: agent_consultation_model.CONSULTATION_MAIN_MODEL, agent_id: 'unit-1' },
		],
	])('still refuses %s', (label, fields) => {
		expect(outcome_on(label.replaceAll(' ', '-'), fields).reason).toBe(investigation_reads.REASON)
	})
})
