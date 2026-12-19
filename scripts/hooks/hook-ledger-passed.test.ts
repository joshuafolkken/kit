import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { lane_transcript_calls, type ToolCall } from '#scripts/lane/lane-transcript-calls'
import { implementation_cut } from '#scripts/rules/implementation-cut'
import { time_batch_guard } from '#scripts/time-runtime/time-batch-guard'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { hook_ledger } from './hook-ledger'
import { hook_ledger_passed } from './hook-ledger-passed'
import type { LedgerLine } from './hook-ledger-read'

// joshuafolkken/kit#9536: a refusal counts as passed unchanged only when the session's next call that
// went through is the refused call made again with the same whole input.

const REFUSED_AT = '2026-12-08T10:00:00.000Z'
const LEDGER_AT = '2026-12-08T10:00:01.000Z'
const LATER_AT = '2026-12-08T10:01:00.000Z'
const LAST_AT = '2026-12-08T10:02:00.000Z'
const PROMPT = 'Read how the ledger counts'
const AGENT_INPUT = { prompt: PROMPT, subagent_type: 'investigator' }
const EDIT_INPUT = { file_path: 'a.ts', old_string: 'a', new_string: 'b' }
const make_directory = temporary_directory('suite')

interface Step {
	tool: string
	input: Record<string, unknown>
	is_error: boolean
	at: string
}

function message(type: string, block: Record<string, unknown>, at: string): string {
	return JSON.stringify({ type, timestamp: at, message: { content: [block] } })
}

function transcript_lines(step: Step, index: number): Array<string> {
	const id = `call-${String(index)}`
	const use = { type: 'tool_use', id, name: step.tool, input: step.input }
	const result = { type: 'tool_result', tool_use_id: id, content: '', is_error: step.is_error }

	return [message('assistant', use, step.at), message('user', result, step.at)]
}

function calls_of(steps: ReadonlyArray<Step>): ReadonlyArray<ToolCall> {
	const raw = steps.flatMap((step, index) => transcript_lines(step, index)).join('\n')

	return lane_transcript_calls.parse({ session_id: 'session', lane: '' }, raw)
}

function refusal(tool: string, command: string): LedgerLine {
	return {
		at: LEDGER_AT,
		hook: 'pretool-guard',
		rule: 'rule',
		tool,
		session: 'session',
		command,
		role: '',
		agent_id: '',
		is_notice: false,
	}
}

function refused(tool: string, input: Record<string, unknown>): Step {
	return { tool, input, is_error: true, at: REFUSED_AT }
}

function passed(tool: string, input: Record<string, unknown>, at = LATER_AT): Step {
	return { tool, input, is_error: false, at }
}

describe('hook_ledger_passed.went_through', () => {
	it('counts the refused call made again with the same input', () => {
		const steps = [refused('Agent', AGENT_INPUT), passed('Agent', AGENT_INPUT)]

		expect(hook_ledger_passed.went_through(refusal('Agent', PROMPT), calls_of(steps))).toBe(true)
	})

	it.each([
		['a model named', { ...AGENT_INPUT, model: 'sonnet' }],
		['the investigator run in the foreground', { ...AGENT_INPUT, run_in_background: false }],
	])('does not count a re-issue with %s', (_label, again) => {
		const steps = [refused('Agent', AGENT_INPUT), passed('Agent', again)]

		expect(hook_ledger_passed.went_through(refusal('Agent', PROMPT), calls_of(steps))).toBe(false)
	})

	it('does not count a refusal met by another call first, as a lane plan written', () => {
		const steps = [
			refused('Edit', EDIT_INPUT),
			passed('Bash', { command: 'pnpm josh lane:plan' }),
			passed('Edit', EDIT_INPUT, LAST_AT),
		]

		expect(hook_ledger_passed.went_through(refusal('Edit', 'a.ts'), calls_of(steps))).toBe(false)
	})

	it('does not count a refusal whose call the transcript never shows refused', () => {
		const steps = [passed('Edit', EDIT_INPUT)]

		expect(hook_ledger_passed.went_through(refusal('Edit', 'a.ts'), calls_of(steps))).toBe(false)
	})
})

// The implementation-phase cut passes its reissued edit by design, so that pass is no wrong refusal.
// A session whose refused Edit then went through unchanged; its path is returned.
function reissued_session(): string {
	const session = path.join(make_directory('hook-ledger-passed-test-'), 'session.jsonl')
	const steps = [refused('Edit', EDIT_INPUT), passed('Edit', EDIT_INPUT)]
	const raw = steps.flatMap((step, index) => transcript_lines(step, index)).join('\n')

	writeFileSync(session, `${raw}\n`)

	return session
}

describe('hook_ledger_passed.read_passed — a refusal reissued by design', () => {
	it('counts another rule’s reissue but not the implementation-phase cut’s', async () => {
		const other = { ...refusal('Edit', 'a.ts'), session: reissued_session() }
		const cut = {
			...other,
			rule: hook_ledger.rule_of(implementation_cut.IMPLEMENTATION_CUT_REASON),
		}

		expect([...(await hook_ledger_passed.read_passed([other, cut]))]).toStrictEqual([other])
	})

	// joshuafolkken/kit#9893: the cut's lines are named by its row id now.
	it('does not count the implementation-phase cut’s reissue under its row id', async () => {
		const cut = {
			...refusal('Edit', 'a.ts'),
			session: reissued_session(),
			rule: implementation_cut.ROW.id,
		}

		expect([...(await hook_ledger_passed.read_passed([cut]))]).toStrictEqual([])
	})

	// The batching refusal asks for the unchanged reissue, so that pass is no wrong refusal either.
	it('does not count the batching guard’s reissue, under its row id or its prose', async () => {
		const base = { ...refusal('Edit', 'a.ts'), session: reissued_session() }
		const by_id = { ...base, rule: time_batch_guard.ROW_ID }
		const by_prose = { ...base, rule: hook_ledger.rule_of(time_batch_guard.REASON) }

		expect([...(await hook_ledger_passed.read_passed([by_id, by_prose]))]).toStrictEqual([])
	})

	// A demoted rule's notice let its call run, so the call going through is no wrong refusal.
	it('never counts a notice row', async () => {
		const notice = { ...refusal('Edit', 'a.ts'), session: reissued_session(), is_notice: true }

		expect([...(await hook_ledger_passed.read_passed([notice]))]).toStrictEqual([])
	})
})
