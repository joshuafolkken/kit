import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { agent_role_profile } from './agent-role-profile'
import { agent_session_role } from './agent-session-role'

const ABSENT_MARK = 'absent mark'

function linked(): boolean {
	return true
}

function unlinked(): boolean {
	return false
}

describe('agent_session_role', () => {
	it.each(['gpt-6.1-sol', 'gpt-6.1-astra', 'claude-fable-5-1'])(
		'uses launcher roles independently of model %s',
		(model) => {
			for (const role of ['scheduler', 'reviewer', undefined, 'unknown', 'worker']) {
				const source = { [agent_session_role.KEY]: role, model }

				expect(agent_session_role.can_implement(source)).toBe(role === 'worker')
				expect(agent_session_role.scope_line(source, linked)).toContain(
					role === 'worker' ? 'implementation is permitted' : 'operations only',
				)
			}
		},
	)

	it('reads the reviewer fragment as a reviewer session', () => {
		const source = agent_session_role.env_for(agent_role_profile.REVIEWER)

		expect(agent_session_role.is_reviewer(source)).toBe(true)
	})

	it.each([
		[ABSENT_MARK, {}],
		['worker', agent_session_role.env_for(agent_role_profile.WORKER)],
		['scheduler', agent_session_role.env_for(agent_role_profile.SCHEDULER)],
		['unknown value', { [agent_session_role.KEY]: '1' }],
	])('reads an %s as a session that is not a reviewer', (_name, source) => {
		expect(agent_session_role.is_reviewer(source)).toBe(false)
	})

	// joshuafolkken/kit#6901: the consultation main line is told apart by its launch, not its model.
	it.each([
		['worker', agent_session_role.env_for(agent_role_profile.WORKER), true],
		['reviewer', agent_session_role.env_for(agent_role_profile.REVIEWER), true],
		['scheduler', agent_session_role.env_for(agent_role_profile.SCHEDULER), true],
		[ABSENT_MARK, {}, false],
		['empty mark', { [agent_session_role.KEY]: '' }, false],
	])('reads a %s session as launched: %s', (_name, source, expected) => {
		expect(agent_session_role.is_launched(source)).toBe(expected)
	})
})

// The line rides on every prompt: it carries the session's facts and pointers, each rule living once
// in the document it points at.
const LINE_BUDGET = 400
const PRINCIPLES = 'prompts/collaboration-workflow/principles.md'
const NO_FILING = 'prompts/collaboration-workflow/no-filing.md'

// joshuafolkken/kit#7783: a filing instruction in consultation is kickoff new, handed off.
// joshuafolkken/kit#7755: an imperative request goes through investigate, plan and filing plan.
const CONSULTATION_ROUTE: ReadonlyArray<string> = [
	// joshuafolkken/kit#9166: the brief path comes from the command, never a shared fixed one.
	'`pnpm josh run:handoff kickoff new --brief-file <path>` (`<path>` from `run:handoff brief-path`)',
	'an imperative request gets investigation, a plan and a filing plan',
	`\`${PRINCIPLES}\` → "consult-vs-execute"`,
]

// joshuafolkken/kit#9520: these ride only on a turn that asks for no-filing work.
// joshuafolkken/kit#9305: the line points to the full no-filing procedure.
const NO_FILING_ROUTE: ReadonlyArray<string> = [
	'「起票せずに」',
	'investigator and producer subagents, never edited here',
	`read \`${NO_FILING}\` before the first dispatch`,
]

function no_filing_line(): string {
	return agent_session_role.scope_line({}, linked, true)
}

// joshuafolkken/kit#7293: the consultation scope must not read as unconditional filing permission.
describe('agent_session_role.scope_line', () => {
	it('grants filing only on explicit instruction outside a worker lane', () => {
		const line = agent_session_role.scope_line({}, linked)

		expect(line).toContain('file only on explicit instruction')
		expect(line).not.toContain('consultation, filing and operations')
	})

	it.each(CONSULTATION_ROUTE)(
		'names the consultation route outside a worker lane: %s',
		(phrase) => {
			expect(agent_session_role.scope_line({}, linked)).toContain(phrase)
		},
	)

	it('stays within its per-prompt budget', () => {
		expect(agent_session_role.scope_line({}, linked).length).toBeLessThan(LINE_BUDGET)
		expect(no_filing_line().length).toBeLessThan(LINE_BUDGET + LINE_BUDGET / 2)
	})

	it.each(NO_FILING_ROUTE)('names the no-filing route on a no-filing turn: %s', (phrase) => {
		expect(no_filing_line()).toContain(phrase)
	})

	it.each(NO_FILING_ROUTE)('leaves the no-filing route off any other turn: %s', (phrase) => {
		expect(agent_session_role.scope_line({}, linked)).not.toContain(phrase)
	})

	it('keeps the worker lane line free of the filing plan', () => {
		const line = agent_session_role.scope_line(
			agent_session_role.env_for(agent_role_profile.WORKER),
			unlinked,
		)

		expect(line).toBe(
			'Session scope: implementation lane; implementation is permitted by the launcher role.',
		)
	})
})

// joshuafolkken/kit#8262: a consultation artifact has its own scratch route, kept in its one document.
describe('agent_session_role.scope_line — the scratch route', () => {
	it('keeps the scratch route for a consultation artifact in the output-bounds document', () => {
		const document = readFileSync('prompts/collaboration-workflow/output-bounds.md', 'utf8')

		expect(document).toContain('相談で作る画像・図など）')
		expect(document).toContain('`.josh/tmp/scratch/`')
		expect(document).toContain('`pnpm josh scratch:run <path>`')
		expect(document).toContain('一時的な Python スクリプトは作らない')
	})
})

// joshuafolkken/kit#8943, #8973, #9076, #9091: the procedure the line points at holds the producer,
// checkpoint and finish rules the line once restated.
describe('agent_session_role.scope_line — the pointed procedure', () => {
	it.each([
		'`isolation: "worktree"`',
		'`pnpm josh producer:brief <name>`',
		'`pnpm josh git:checkpoint <name> "<what>" --merge <other>`',
		'仕上げる `producer` を SendMessage で続ける',
		'テスト・`pnpm josh gate`・コミット前レビューは仕上げに回す',
		'「確認不要」',
		'すべてがリリースされる時刻が最も早い渡し方を選ぶ',
		'「起票せずにモードを終了」・resume・`/clear` → 宣言が終わる',
	])('keeps the rule in the no-filing procedure: %s', (rule) => {
		expect(readFileSync(NO_FILING, 'utf8')).toContain(rule)
	})
})

// joshuafolkken/kit#7756: nothing can be filed without GitHub, so the line drops the filing plan.
describe('agent_session_role.scope_line without GitHub', () => {
	it('answers an imperative request with a plan only when GitHub is not linked', () => {
		const line = agent_session_role.scope_line({}, unlinked)

		expect(line).toContain('GitHub is not linked')
		expect(line).toContain('investigation and a plan only, without a filing plan')
		expect(line).not.toContain('a plan and a filing plan')
		expect(line).not.toContain('kickoff new')
		expect(line).toContain('"consult-vs-execute"')
	})

	it('reads the GitHub link only outside a worker lane', () => {
		const is_linked = vi.fn(linked)

		agent_session_role.scope_line(agent_session_role.env_for(agent_role_profile.WORKER), is_linked)

		expect(is_linked).not.toHaveBeenCalled()
	})
})
