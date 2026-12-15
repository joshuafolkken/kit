import { reply_close } from '#scripts/rules/reply-close'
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

// joshuafolkken/kit#7783: a filing instruction in consultation is kickoff new, handed off.
// joshuafolkken/kit#7755: an imperative request goes through investigate, plan and filing plan.
// joshuafolkken/kit#8943: no-filing work defers tests, the gate and the review to the finish.
// joshuafolkken/kit#8973: the producer builds in its own worktree, never in this checkout.
// joshuafolkken/kit#9076: the person may declare no-filing work once for the session.
const CONSULTATION_ROUTE: ReadonlyArray<string> = [
	// joshuafolkken/kit#9166: the brief path comes from the command, never a shared fixed one.
	'hand it to `pnpm josh run:handoff kickoff new --brief-file <path>`, `<path>` from `run:handoff brief-path`',
	'imperative request with investigation, a plan and a filing plan',
]

// joshuafolkken/kit#9520: these ride only on a turn that asks for no-filing work.
const NO_FILING_ROUTE: ReadonlyArray<string> = [
	'「起票せずに」',
	'investigator and producer subagents, never edited by this session',
	'the producer is dispatched with `isolation: "worktree"` and never edits this checkout',
	'tests, the gate and the review wait for the finish unless asked for now',
	// 2026-12-02: the owner checks the running result before the gate and the review.
	'a finished build or fix is reported to the person before the gate or the review, which start on their go, or at once where the person said no confirmation is needed (「確認不要」)',
	'declare it for the whole session with 「このセッションは起票せずに」',
	'end it with 「起票せずにモードを終了」 (a resume or `/clear` ends it too)',
	'each closing note also shows the declaration',
	// A no-news reply to an automated notice is its two close lines, with none of the other notes.
	reply_close.QUIET_NOTICE_EXEMPTION,
	// joshuafolkken/kit#9305: the no-filing summary points to its full procedure.
	'`prompts/collaboration-workflow/no-filing.md`',
]

function no_filing_line(): string {
	return agent_session_role.scope_line({}, linked, true)
}

// joshuafolkken/kit#7293: the consultation scope must not read as unconditional filing permission.
describe('agent_session_role.scope_line', () => {
	it('grants filing only on the user’s explicit instruction outside a worker lane', () => {
		const line = agent_session_role.scope_line({}, linked)

		expect(line).toContain('filing only on the user’s explicit instruction')
		expect(line).not.toContain('consultation, filing and operations')
	})

	it.each(CONSULTATION_ROUTE)(
		'names the consultation route outside a worker lane: %s',
		(phrase) => {
			expect(agent_session_role.scope_line({}, linked)).toContain(phrase)
		},
	)

	// joshuafolkken/kit#8262: a consultation artifact has its own scratch route.
	it('names the scratch route for a consultation artifact outside a worker lane', () => {
		const line = agent_session_role.scope_line({}, linked)

		expect(line).toContain('`.josh/tmp/scratch/`')
		expect(line).toContain('`pnpm josh scratch:run <path>`')
		expect(line).toContain('in TypeScript, never Python')
		expect(line).toContain('`prompts/collaboration-workflow/output-bounds.md`')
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

// joshuafolkken/kit#9091: a producer checkpoints its `wip/<name>` branch for its replacement.
describe('agent_session_role.scope_line — producer checkpoints', () => {
	it.each([
		'each request goes to a producer at once',
		'requests whose files do not overlap may go to separate producers at the same time on the same branch',
		// 2026-12-09: a fresh producer per request keeps each context short instead of auto-compacting.
		'overlapping or ordered ones go in arrival order, each to a fresh producer started after the previous checkpoint',
		// 2026-12-15: the stamps are kept per worktree, so the finish stays with one producer.
		'continues the same finishing producer by SendMessage',
		'only a correction to the request a producer is building goes to it by SendMessage',
		'commits a `WIP checkpoint:` after each finished request or before it stops',
		'a replacement producer starts from that branch instead of copied files',
		// 2026-12-02: the user's measure is the time until everything is released.
		'the branches are chosen so everything is released soonest',
		'no-filing requests go on one `wip/<name>` branch by default, and overlapping or ordered ones always share it',
		'a deliverable whose files overlap no other may be built on its own `wip/<name>`',
		'before the finish a producer merges the others into the one kept, and the finish and the run happen once',
		'each brief names exactly one branch (its standing part: `pnpm josh producer:brief <name>`)',
	])('names the checkpoint route on a no-filing turn: %s', (phrase) => {
		expect(no_filing_line()).toContain(phrase)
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
		expect(line).toContain('Model names and conversational requests do not grant')
	})

	it('reads the GitHub link only outside a worker lane', () => {
		const is_linked = vi.fn(linked)

		agent_session_role.scope_line(agent_session_role.env_for(agent_role_profile.WORKER), is_linked)

		expect(is_linked).not.toHaveBeenCalled()
	})
})
