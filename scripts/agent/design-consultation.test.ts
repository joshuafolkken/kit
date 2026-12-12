import { own_transcript } from '#scripts/cost-runtime/own-transcript'
import { describe, expect, it, vi } from 'vitest'
import { design_consultation, type ConsultationSession } from './design-consultation'

vi.mock('#scripts/cost-runtime/own-transcript', () => ({ own_transcript: { read: vi.fn() } }))

const SESSION: ConsultationSession = { cwd: '/repo', environment: {} }
const PLAN = `## 計画\n\n${design_consultation.PLAN_HEADING}\n\n- A or B\n`
const CONCLUSION = `${design_consultation.CONCLUSION_PREFIX} B — fewer moving parts`
const PARK = `### 選択肢\n1. A\n### 推奨\n1 reason\n${CONCLUSION}\n`

function agent_line(input: Record<string, unknown>): string {
	const block = { type: 'tool_use', id: 'toolu_1', name: 'Agent', input }

	return JSON.stringify({ type: 'assistant', message: { content: [block] } })
}

function with_calls(...inputs: ReadonlyArray<Record<string, unknown>>): void {
	vi.mocked(own_transcript.read).mockReturnValue(
		inputs.map((input) => agent_line(input)).join('\n'),
	)
}

const CONSULT = { subagent_type: 'design-consultant', prompt: 'which?' }
const PLAN_COMMAND = 'issue:plan'

describe('design_consultation.refusal_of — the plan signal', () => {
	it('passes a plan with no approach-choice section without reading the session', () => {
		vi.mocked(own_transcript.read).mockClear()

		expect(design_consultation.refusal_of('plan', '## 計画\n\n### 変更\n', SESSION)).toBeUndefined()
		expect(own_transcript.read).not.toHaveBeenCalled()
	})

	it('refuses a plan with the section when the session never consulted', () => {
		with_calls({ subagent_type: 'investigator' })

		expect(design_consultation.refusal_of('plan', PLAN, SESSION)).toContain(PLAN_COMMAND)
	})

	it('passes a consulted plan that carries the conclusion line', () => {
		with_calls(CONSULT)

		expect(
			design_consultation.refusal_of('plan', `${PLAN}${CONCLUSION}\n`, SESSION),
		).toBeUndefined()
	})

	it('refuses a consulted plan that leaves the conclusion out', () => {
		with_calls(CONSULT)

		expect(design_consultation.refusal_of('plan', PLAN, SESSION)).toContain('no `相談: …` line')
	})

	it('refuses a plan whose approach-choice heading has another level or more text', () => {
		with_calls()

		expect(
			design_consultation.refusal_of('plan', '## 計画\n\n## 方式の選択（A か B か）\n', SESSION),
		).toContain(PLAN_COMMAND)
	})

	it('is not checked outside a Claude session', () => {
		vi.mocked(own_transcript.read).mockReturnValue(undefined)

		expect(design_consultation.refusal_of('plan', PLAN, SESSION)).toBeUndefined()
	})
})

describe('design_consultation.refusal_of — the park signal', () => {
	it('refuses every park the session did not consult on', () => {
		with_calls()

		expect(design_consultation.refusal_of('park', PARK, SESSION)).toContain('run:park')
	})

	it('passes a consulted park whose body keeps the conclusion', () => {
		with_calls({ ...CONSULT, subagent_type: 'kit:design-consultant' })

		expect(design_consultation.refusal_of('park', PARK, SESSION)).toBeUndefined()
	})
})

describe('design_consultation.refusal_of — the design model', () => {
	it('counts a call naming a Fable id as the default fable model', () => {
		with_calls({ ...CONSULT, model: 'claude-fable-5-2' })

		expect(design_consultation.refusal_of('park', PARK, SESSION)).toBeUndefined()
	})

	it('does not count a call on another model than the default', () => {
		with_calls({ ...CONSULT, model: 'opus' })

		expect(design_consultation.refusal_of('park', PARK, SESSION)).toContain('`fable`')
	})

	it('counts only calls on the model JOSH_DESIGN_MODEL names', () => {
		const session = { ...SESSION, environment: { JOSH_DESIGN_MODEL: 'opus' } }

		with_calls(CONSULT)
		expect(design_consultation.refusal_of('park', PARK, session)).toContain('`opus`')
		with_calls({ ...CONSULT, model: 'opus' })
		expect(design_consultation.refusal_of('park', PARK, session)).toBeUndefined()
		with_calls({ ...CONSULT, model: 'claude-opus-5-5' })
		expect(design_consultation.refusal_of('park', PARK, session)).toBeUndefined()
	})

	it('is not checked on a design model no Agent call can name', () => {
		const session = { ...SESSION, environment: { JOSH_DESIGN_MODEL: 'gpt-6.1-sol' } }

		with_calls()
		expect(design_consultation.refusal_of('park', PARK, session)).toBeUndefined()
		expect(design_consultation.marked('park', PARK, session)).toBe(PARK)
	})
})

describe('design_consultation.marked', () => {
	it('appends the count marker for the signal', () => {
		with_calls(CONSULT, CONSULT, { ...CONSULT, model: 'sonnet' })

		expect(design_consultation.marked('park', PARK, SESSION)).toBe(
			`${PARK}\n\n<!-- josh:design-consultation park calls=2 -->`,
		)
	})

	it('leaves a body without the signal, or outside a session, as it is', () => {
		with_calls(CONSULT)
		expect(design_consultation.marked('plan', '### 変更\n', SESSION)).toBe('### 変更\n')
		vi.mocked(own_transcript.read).mockReturnValue(undefined)
		expect(design_consultation.marked('plan', PLAN, SESSION)).toBe(PLAN)
	})
})
