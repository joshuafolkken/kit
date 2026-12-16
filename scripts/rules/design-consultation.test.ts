import { describe, expect, it } from 'vitest'
import { design_stop } from './design-consultation'

const { has_signal, is_consulted, prompt_hint, reason } = design_stop

const DESIGN_AGENT = 'design-consultant'
const NOT_LAUNCHED = {}
const MAIN_MODEL = 'claude-opus-5-5'
const TIMESTAMP = '2026-12-08T00:00:00.000Z'
const AUTO_DECIDED = 'Auto-decided: `a` over `b` because `c`.'
const DESIGN_PROMPT = '設計: layout'
const DESIGN_PAYLOAD = JSON.stringify({ prompt: DESIGN_PROMPT })
const OPUS_DESIGN = { JOSH_DESIGN_MODEL: 'opus' }
const OPUS_ARGUMENT = 'model: "opus"'
const DECISION_TABLE = '| 案 | 推奨と理由 |\n| --- | --- |\n| A | 推奨 |'
const FABLE = 'fable'
const FABLE_ID = 'claude-fable-5-2'
const ORGANIZE_PROMPT = 'Issue を整理して'
const NON_CLAUDE = 'gpt-6.1-astra'
const PERSON_TURN = { is_notice_turn: false, is_decision_repeated: false }
const NOTICE_TURN = { is_notice_turn: true, is_decision_repeated: false }
const REPEATED_TURN = { is_notice_turn: false, is_decision_repeated: true }

function prompt_line(content: string): string {
	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message: { role: 'user', content } })
}

function dispatch_line(agent: string, model: string): string {
	const input = { subagent_type: agent, model, prompt: 'weigh it' }
	const block = { type: 'tool_use', id: 'toolu_1', name: 'Agent', input }
	const message = { model: MAIN_MODEL, content: [block] }

	return JSON.stringify({ type: 'assistant', timestamp: TIMESTAMP, message })
}

function reply_line(model: string): string {
	const content = [{ type: 'text', text: 'done' }]

	return JSON.stringify({ type: 'assistant', timestamp: TIMESTAMP, message: { model, content } })
}

function tail_of(...lines: ReadonlyArray<string>): string {
	return lines.join('\n')
}

// A turn opened by a design prompt, followed by the given lines.
function design_turn(...lines: ReadonlyArray<string>): string {
	return tail_of(prompt_line(DESIGN_PROMPT), ...lines)
}

describe('has_signal for an Auto-decided line', () => {
	it('fires at line start, behind a bullet or emphasis', () => {
		expect(has_signal(`Done.\n- **${AUTO_DECIDED}**`, undefined, PERSON_TURN)).toBe(true)
	})

	it('is quiet for a mid-line quote and for the operational label', () => {
		expect(has_signal(`The log line is ${AUTO_DECIDED}`, undefined, PERSON_TURN)).toBe(false)
		expect(has_signal('Auto-decided（運用）: `retry` over `park`.', undefined, PERSON_TURN)).toBe(
			false,
		)
	})
})

describe('has_signal', () => {
	it('reads an Auto-decided line and a recommendation table in the reply', () => {
		expect(has_signal(AUTO_DECIDED, undefined, PERSON_TURN)).toBe(true)
		expect(has_signal(DECISION_TABLE, undefined, PERSON_TURN)).toBe(true)
	})

	it.each([
		'この構成を考えて',
		'案を提案して',
		'これどう思う？',
		DESIGN_PROMPT,
		'設計：全角のコロン',
		'Design: layout',
		'What do you think of this?',
	])('reads the request word in %s', (prompt) => {
		expect(has_signal('ok', prompt, PERSON_TURN, NOT_LAUNCHED)).toBe(true)
	})

	it('is quiet with no signal, an unlisted word, and for a notice-opened turn prompt', () => {
		expect(has_signal('推奨と理由 in prose', 'fix the bug', PERSON_TURN, NOT_LAUNCHED)).toBe(false)
		expect(has_signal('ok', ORGANIZE_PROMPT, PERSON_TURN, NOT_LAUNCHED)).toBe(false)
		expect(has_signal('ok', DESIGN_PROMPT, NOTICE_TURN, NOT_LAUNCHED)).toBe(false)
	})

	it('reads a request word only whole, not inside a longer word', () => {
		expect(has_signal('ok', 'merge the proposed fix', PERSON_TURN, NOT_LAUNCHED)).toBe(false)
		expect(has_signal('ok', 'propose a layout', PERSON_TURN, NOT_LAUNCHED)).toBe(true)
	})

	it('reads the list JOSH_DESIGN_PROMPT_WORDS sets in place of the default', () => {
		const environment = { JOSH_DESIGN_PROMPT_WORDS: ' 整理して , Weigh ' }

		expect(has_signal('ok', ORGANIZE_PROMPT, PERSON_TURN, environment)).toBe(true)
		expect(has_signal('ok', 'weigh it', PERSON_TURN, environment)).toBe(true)
		expect(has_signal('ok', 'これを考えて', PERSON_TURN, environment)).toBe(false)
	})
})

describe('has_signal on a repeated decision table', () => {
	it('skips the table signal when the table repeats an earlier turn, not the Auto-decided one', () => {
		expect(has_signal(DECISION_TABLE, undefined, REPEATED_TURN, NOT_LAUNCHED)).toBe(false)
		expect(has_signal(AUTO_DECIDED, undefined, REPEATED_TURN, NOT_LAUNCHED)).toBe(true)
		expect(has_signal(DECISION_TABLE, DESIGN_PROMPT, REPEATED_TURN, NOT_LAUNCHED)).toBe(true)
	})
})

describe('has_signal on the recommendation column', () => {
	it('is quiet on the operational column', () => {
		const operational = '| 案 | 推奨と理由（運用） |\n| --- | --- |\n| A | 推奨 |'

		expect(has_signal(operational, undefined, PERSON_TURN)).toBe(false)
	})

	it('names the operational column in the refusal', () => {
		expect(reason()).toContain('an operational-only table names its column `推奨と理由（運用）`')
	})

	it('still reads the design column, with or without padding', () => {
		expect(has_signal(DECISION_TABLE, undefined, PERSON_TURN)).toBe(true)
		expect(has_signal('|案|推奨と理由|', undefined, PERSON_TURN)).toBe(true)
	})

	it('does not read the name inside a cell’s prose as the header cell', () => {
		const in_prose = '| 案 | 説明 |\n| --- | --- |\n| A | 推奨と理由は下に |'

		expect(has_signal(in_prose, undefined, PERSON_TURN)).toBe(false)
	})
})

describe('is_consulted on a dispatch', () => {
	it.each([
		[DESIGN_AGENT, FABLE],
		[DESIGN_AGENT, FABLE_ID],
		[`kit:${DESIGN_AGENT}`, FABLE],
	])('passes %s on %s', (agent, model) => {
		const tail = design_turn(dispatch_line(agent, model))

		expect(is_consulted(tail, NOT_LAUNCHED)).toBe(true)
	})

	it('refuses a dispatch on another model or of another agent', () => {
		const haiku = design_turn(dispatch_line(DESIGN_AGENT, 'haiku'))
		const other = design_turn(dispatch_line('investigator', FABLE))

		expect(is_consulted(haiku, NOT_LAUNCHED)).toBe(false)
		expect(is_consulted(other, NOT_LAUNCHED)).toBe(false)
	})

	it('follows JOSH_DESIGN_MODEL', () => {
		const tail = design_turn(dispatch_line(DESIGN_AGENT, 'opus'))

		expect(is_consulted(tail, OPUS_DESIGN)).toBe(true)
		expect(is_consulted(tail, NOT_LAUNCHED)).toBe(false)
	})

	it('counts a dispatch followed by a harness user line inside the turn', () => {
		const skill_body = {
			type: 'user',
			isMeta: true,
			timestamp: TIMESTAMP,
			message: { content: 'skill' },
		}
		const tail = design_turn(dispatch_line(DESIGN_AGENT, FABLE), JSON.stringify(skill_body))

		expect(is_consulted(tail, NOT_LAUNCHED)).toBe(true)
	})

	it('does not count a dispatch from an earlier turn', () => {
		const tail = tail_of(dispatch_line(DESIGN_AGENT, FABLE), prompt_line('設計: y'))

		expect(is_consulted(tail, NOT_LAUNCHED)).toBe(false)
	})
})

describe('is_consulted with no dispatch', () => {
	it('is quiet in a launched session and on a main line already on the design model', () => {
		expect(is_consulted(design_turn(), { JOSH_AGENT_ROLE: 'worker' })).toBe(true)
		const on_fable = design_turn(reply_line(FABLE_ID))

		expect(is_consulted(on_fable, NOT_LAUNCHED)).toBe(true)
	})

	it('reads an Opus main line as on the design model when JOSH_DESIGN_MODEL is opus', () => {
		const on_opus = design_turn(reply_line(MAIN_MODEL))

		expect(is_consulted(on_opus, OPUS_DESIGN)).toBe(true)
		expect(is_consulted(on_opus, NOT_LAUNCHED)).toBe(false)
	})

	it('is quiet when no dispatch can name the design model or the main line is not Claude', () => {
		expect(is_consulted(design_turn(), { JOSH_DESIGN_MODEL: NON_CLAUDE })).toBe(true)
		const on_codex = design_turn(reply_line(NON_CLAUDE))

		expect(is_consulted(on_codex, NOT_LAUNCHED)).toBe(true)
	})
})

describe('prompt_hint', () => {
	it('names the unit and the design model for a design prompt', () => {
		const hint = prompt_hint(DESIGN_PAYLOAD, OPUS_DESIGN)

		expect(hint).toContain(DESIGN_AGENT)
		expect(hint).toContain(OPUS_ARGUMENT)
	})

	it('is empty for another prompt, a launched session and a bad payload', () => {
		expect(prompt_hint(JSON.stringify({ prompt: 'fix it' }), NOT_LAUNCHED)).toBe('')
		expect(prompt_hint(DESIGN_PAYLOAD, { JOSH_AGENT_ROLE: 'worker' })).toBe('')
		expect(prompt_hint('not json', NOT_LAUNCHED)).toBe('')
	})

	it('is empty when the design model cannot be dispatched', () => {
		expect(prompt_hint(DESIGN_PAYLOAD, { JOSH_DESIGN_MODEL: NON_CLAUDE })).toBe('')
	})
})

describe('reason', () => {
	it('names the configured design model', () => {
		expect(reason(NOT_LAUNCHED)).toContain('model: "fable"')
		expect(reason(OPUS_DESIGN)).toContain(OPUS_ARGUMENT)
	})

	it('names the design marker and routes operational choices to the operational marker', () => {
		const text = reason(NOT_LAUNCHED)

		expect(text).toContain('a line starting `Auto-decided:`')
		expect(text).toContain('is logged as `Auto-decided（運用）:` instead')
	})
})
