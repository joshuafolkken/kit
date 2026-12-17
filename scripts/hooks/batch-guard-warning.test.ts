import { rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { time_batch_guard } from '#scripts/time-runtime/time-batch-guard'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { afterAll, describe, expect, it } from 'vitest'
import { batch_outcome, notice_refusal_path, refusal_path, warning_path } from './batch-guard'

// The pre-refusal warning: the single-call turn before the refusal names the streak and the turn the
// refusal comes on, a shorter streak stays silent, and the refusal at the limit is unchanged.

const WORK_DIRECTORY = temporary_directory('suite')('batch-guard-warning-')
const WRITTEN_TRANSCRIPTS: Array<string> = []
const { open_turn_lines, target_turn_lines, ms } = time_transcript_fixture

const LIMIT = time_batch_guard.CONSECUTIVE_LIMIT
const NOW_MS = ms(59)
const OPTIONS = { now_ms: NOW_MS, context: hook_context_fixture.of(process.cwd(), {}) }
const CLEAR = { reason: undefined, notice: undefined, fault: undefined }

// `closed` single-call turns, then the turn in flight that the judged call belongs to.
function streak_lines(closed: number): Array<string> {
	const turns = Array.from({ length: closed }, (_unused, turn) =>
		target_turn_lines(turn, [`closed-${String(turn)}.ts`]),
	)

	return [...turns.flat(), ...open_turn_lines(closed, ['open.ts'])]
}

function payload_of(name: string, closed: number): string {
	const target = path.join(WORK_DIRECTORY, `${name}.jsonl`)

	writeFileSync(target, streak_lines(closed).join('\n'))
	WRITTEN_TRANSCRIPTS.push(target)

	return JSON.stringify({
		hook_event_name: 'PreToolUse',
		transcript_path: target,
		tool_name: 'Read',
		tool_input: { file_path: 'scripts/fresh.ts' },
	})
}

afterAll(() => {
	for (const transcript of WRITTEN_TRANSCRIPTS) {
		rmSync(refusal_path(transcript), { force: true })
		rmSync(notice_refusal_path(transcript), { force: true })
		rmSync(warning_path(transcript), { force: true })
	}
})

describe('batching guard — the pre-refusal warning', () => {
	it('warns on the single-call turn one short of the limit', () => {
		const outcome = batch_outcome(payload_of('warn', LIMIT - 2), OPTIONS)

		expect(outcome.reason).toBeUndefined()
		expect(outcome.notice).toContain(`single-call turn ${String(LIMIT - 1)} of ${String(LIMIT)}`)
		expect(outcome.notice).toContain(time_batch_guard.RULE_POINTER)
	})

	it('warns once per turn, not on every call of it', () => {
		const payload = payload_of('warn-once', LIMIT - 2)

		expect(batch_outcome(payload, OPTIONS).notice).toBeDefined()
		expect(batch_outcome(payload, OPTIONS)).toStrictEqual(CLEAR)
	})

	it('stays silent on a shorter streak', () => {
		expect(batch_outcome(payload_of('below', LIMIT - 3), OPTIONS)).toStrictEqual(CLEAR)
	})

	it('refuses at the limit with the unchanged reason and no warning', () => {
		const outcome = batch_outcome(payload_of('refuse', LIMIT - 1), OPTIONS)

		expect(outcome.reason).toBe(time_batch_guard.REASON)
		expect(outcome.notice).toBeUndefined()
	})
})
