import { hook_decision } from '#scripts/josh/hook-decision'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { describe, expect, it } from 'vitest'
import { time_batch_guard } from './time-batch-guard'
import { time_batch_warning } from './time-batch-warning'

// The warning text alone, apart from the hook: it names the single-call turn one short of the
// refusal, stays silent below it, on a call the guard does not judge, and once it has warned this turn.

const { open_turn_lines, target_turn_lines, ms } = time_transcript_fixture

const LIMIT = time_batch_guard.CONSECUTIVE_LIMIT
const FRESH_FILE = 'scripts/fresh.ts'
const READ = { name: 'Read', input: { file_path: FRESH_FILE } }
const WRITE = { name: 'Write', input: { file_path: FRESH_FILE, content: '' } }
const NEVER = { refused_at_ms: hook_decision.NEVER_MS, warned_at_ms: hook_decision.NEVER_MS }

function streak_tail(closed: number): string {
	const turns = Array.from({ length: closed }, (_unused, turn) =>
		target_turn_lines(turn, [`closed-${String(turn)}.ts`]),
	)

	return [...turns.flat(), ...open_turn_lines(closed, ['open.ts'])].join('\n')
}

describe('time_batch_warning.text', () => {
	it('names the turn one short of the refusal', () => {
		expect(time_batch_warning.text(streak_tail(LIMIT - 2), READ, NEVER)).toContain(
			`single-call turn ${String(LIMIT - 1)} of ${String(LIMIT)}`,
		)
	})

	it('stays silent on a shorter streak', () => {
		expect(time_batch_warning.text(streak_tail(LIMIT - 3), READ, NEVER)).toBeUndefined()
	})

	it('stays silent on a whole-file write, which the guard only notices', () => {
		expect(time_batch_warning.text(streak_tail(LIMIT - 2), WRITE, NEVER)).toBeUndefined()
	})

	it('stays silent once it has warned on this turn', () => {
		const record = { ...NEVER, warned_at_ms: ms(59) }

		expect(time_batch_warning.text(streak_tail(LIMIT - 2), READ, record)).toBeUndefined()
	})
})
