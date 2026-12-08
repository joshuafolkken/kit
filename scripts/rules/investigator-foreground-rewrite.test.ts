import { hook_context } from '#scripts/hooks/hook-context'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { investigator_foreground } from './investigator-foreground'

// joshuafolkken/kit#9535: a background `investigator` is given `run_in_background: false` instead of
// being refused. **Both directions matter**: a bare dispatch left as typed keeps the idle wait, and a
// field added where the tool declares none is dropped or rejected by the harness.

const PROMPT = 'Find where the guard reads the transcript'
const INVESTIGATOR = 'investigator'
const ENTRYPOINT = 'CLAUDE_CODE_ENTRYPOINT'

beforeEach(() => {
	vi.stubEnv(ENTRYPOINT, '')
})

afterEach(() => {
	vi.unstubAllEnvs()
})

function investigator_call(fields: Record<string, unknown> = {}): {
	name: string
	input: Record<string, unknown>
} {
	return { name: 'Agent', input: { prompt: PROMPT, subagent_type: INVESTIGATOR, ...fields } }
}

function empty_tail(): string {
	return ''
}

// A tail holding an investigator dispatch that wrote the field as a string — a build whose subagent
// tool declares no `run_in_background`.
function string_field_tail(): string {
	const input = { subagent_type: INVESTIGATOR, run_in_background: 'false' }
	const block = { type: 'tool_use', id: 'toolu_1', name: 'Agent', input }

	return JSON.stringify({
		type: 'assistant',
		timestamp: '2026-01-01T00:00:00.000Z',
		message: { role: 'assistant', content: [block] },
	})
}

// The rewrite of an investigator dispatch with these extra fields, on an empty tail.
function rewrite_of(fields: Record<string, unknown> = {}): Record<string, unknown> | undefined {
	return investigator_foreground.foreground_input(
		investigator_call(fields),
		empty_tail,
		hook_context.from_process(),
	)
}

describe('investigator_foreground.foreground_input — the rewrite', () => {
	it('adds `run_in_background: false` to a bare investigator dispatch', () => {
		expect(rewrite_of()).toEqual({
			prompt: PROMPT,
			subagent_type: INVESTIGATOR,
			run_in_background: false,
		})
	})

	it.each([
		['a dispatch already in the foreground', { run_in_background: false }],
		[
			'a field written as a string, which the tool does not declare',
			{ run_in_background: 'false' },
		],
	])('leaves %s as typed', (_case, fields) => {
		expect(rewrite_of(fields)).toBeUndefined()
	})

	it('adds nothing once the tail shows a dispatch that wrote the field as a string', () => {
		const call = investigator_call()

		expect(
			investigator_foreground.foreground_input(
				call,
				string_field_tail,
				hook_context.from_process(),
			),
		).toBeUndefined()
	})

	it('adds nothing in VS Code, whose tool declares no background field', () => {
		vi.stubEnv(ENTRYPOINT, 'claude-vscode')

		expect(rewrite_of()).toBeUndefined()
	})
})
