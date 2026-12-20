import { describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { design_foreground } from './design-foreground'

// joshuafolkken/kit#10014: a `design-consultant` in the background lets the main line show a
// recommendation table before the unit answers, so the row runs that dispatch with
// `run_in_background: false`. A row that speaks on a foreground call, another agent type or a launched
// session rewrites a call that already did the right thing.

const UNIT = 'design-consultant'
const MODEL = 'fable'
const MAIN_LINE: NodeJS.ProcessEnv = {}
const LAUNCHED: NodeJS.ProcessEnv = { JOSH_AGENT_ROLE: 'worker' }

function agent_call(
	input: Record<string, unknown>,
	name = 'Agent',
): { name: string; input: Record<string, unknown> } {
	return { name, input: { prompt: 'weigh it', model: MODEL, ...input } }
}

describe('design_foreground.is_background_design', () => {
	it.each([
		['a background dispatch', agent_call({ subagent_type: UNIT, run_in_background: true })],
		['a dispatch with no field', agent_call({ subagent_type: UNIT })],
		['the consumer spelling', agent_call({ subagent_type: `kit:${UNIT}` })],
		['the published `Task` spelling', agent_call({ subagent_type: UNIT }, 'Task')],
	])('fires on %s', (_case, call) => {
		expect(design_foreground.is_background_design(call, MAIN_LINE)).toBe(true)
	})

	it.each([
		['a foreground dispatch', agent_call({ subagent_type: UNIT, run_in_background: false })],
		['an `investigator`', agent_call({ subagent_type: 'investigator' })],
	])('is quiet on %s', (_case, call) => {
		expect(design_foreground.is_background_design(call, MAIN_LINE)).toBe(false)
	})

	it('is quiet in a launched session and in VS Code, whose tool drops the field', () => {
		const call = agent_call({ subagent_type: UNIT })
		const vscode: NodeJS.ProcessEnv = { CLAUDE_CODE_ENTRYPOINT: 'claude-vscode' }

		expect(design_foreground.is_background_design(call, LAUNCHED)).toBe(false)
		expect(design_foreground.is_background_design(call, vscode)).toBe(false)
	})
})

describe('design_foreground.foreground_input', () => {
	it('adds `run_in_background: false` and keeps the other fields', () => {
		const call = agent_call({ subagent_type: UNIT, run_in_background: true })

		expect(design_foreground.foreground_input(call, MAIN_LINE)).toStrictEqual({
			...call.input,
			run_in_background: false,
		})
	})

	it('leaves a foreground dispatch and a launched session’s call alone', () => {
		const foreground = agent_call({ subagent_type: UNIT, run_in_background: false })
		const launched = agent_call({ subagent_type: UNIT })

		expect(design_foreground.foreground_input(foreground, MAIN_LINE)).toBeUndefined()
		expect(design_foreground.foreground_input(launched, LAUNCHED)).toBeUndefined()
	})
})

describe('design_foreground.ROW', () => {
	it('is delivered with its rewrite note', () => {
		const row = delivered_rules.DELIVERED_RULES.find((rule) => rule.id === 'design-foreground')

		expect(row?.rewrite_note).toBe(design_foreground.DESIGN_FOREGROUND_NOTE)
	})
})
