import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { git_spawn } from '#scripts/git/git-spawn'
import { reply_close } from '#scripts/rules/reply-close'
import { stop_rules } from '#scripts/rules/stop-rules'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { HookContext } from './hook-context'
import { hook_ledger } from './hook-ledger'
import { refusal_rule_id } from './refusal-rule-id'

vi.mock('#scripts/git/git-spawn', () => ({ git_spawn: { read: vi.fn() } }))

const make_directory = temporary_directory('suite')
const scratch = make_directory('hook-ledger-test-')
const HOOK = 'pretool-guard'
const TRANSCRIPT = '/sessions/a.jsonl'
const COMMAND = 'pnpm josh gate'
const CONTEXT_ROLE = 'context-role'
const BATCHING_REASON = '⛔ batching: 3 single-call turns in a row. Reissue this.'
const BATCHING_VARIANT = 'N single-call turns in a row'
const LANE_BRANCH = '9893-lane'
const GIT_STATUS_ID = 'direct-git-status'
const GIT_STATUS_REASON = '⛔ direct git status: use `pnpm josh tree:status`.'
const STOP_REFUSAL = {
	hook: 'stop-guard',
	reason: 'held',
	raw_payload: JSON.stringify({ transcript_path: TRANSCRIPT }),
}
const BASH_PAYLOAD = JSON.stringify({
	tool_name: 'Bash',
	tool_input: { command: COMMAND },
	transcript_path: TRANSCRIPT,
})

// The ledger at `directory`, written from a call carrying no environment.
function at(directory: string): { directory: string; context: HookContext } {
	return { directory, context: hook_context_fixture.of(scratch, {}) }
}

function lines_in(directory: string): Array<string> {
	const day = new Date().toISOString().slice(0, 10)

	return readFileSync(path.join(directory, `${day}.jsonl`), 'utf8')
		.trimEnd()
		.split('\n')
}

describe('hook_ledger.record', () => {
	it('appends one line per refusal, naming the hook, rule, tool, Issue and command', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue('6587-lane')
		const directory = path.join(scratch, 'one')

		await hook_ledger.record(
			{ hook: HOOK, reason: BATCHING_REASON, raw_payload: BASH_PAYLOAD },
			at(directory),
		)
		const lines = lines_in(directory)

		expect(lines).toHaveLength(1)
		expect(JSON.parse(lines[0] ?? '')).toMatchObject({
			hook: HOOK,
			rule: 'batching',
			matched: BATCHING_VARIANT,
			tool: 'Bash',
			issue: 6587,
			session: TRANSCRIPT,
			command: COMMAND,
		})
	})

	it('records a Stop refusal under the Stop tool, with no Issue off a branch naming none', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue('main')
		const directory = path.join(scratch, 'stop')

		await hook_ledger.record(STOP_REFUSAL, at(directory))

		const entry: unknown = JSON.parse(lines_in(directory)[0] ?? '')

		expect(entry).toMatchObject({ tool: 'Stop', rule: 'held', command: '' })
		expect(entry).not.toHaveProperty('issue')
	})

	it('writes nothing under a test run, so a hook suite never reaches the real ledger', async () => {
		expect(hook_ledger.ledger_directory()).toBeUndefined()

		await expect(
			hook_ledger.record_reason(HOOK, BATCHING_REASON, BASH_PAYLOAD),
		).resolves.toBeUndefined()
	})
})

// A demoted rule's notice ran its call, so it is marked apart from a refusal.
describe('hook_ledger.record is_notice', () => {
	it('marks a demoted notice is_notice, and a refusal not', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue('main')
		const directory = path.join(scratch, 'notice')
		const refusal = { hook: HOOK, reason: BATCHING_REASON, raw_payload: BASH_PAYLOAD }

		await hook_ledger.record({ ...refusal, is_notice: true }, at(directory))
		await hook_ledger.record(refusal, at(directory))

		const notices = lines_in(directory).map(
			(line) => z.object({ is_notice: z.boolean() }).parse(JSON.parse(line)).is_notice,
		)

		expect(notices).toStrictEqual([true, false])
	})
})

describe('hook_ledger.record rule id', () => {
	afterEach(() => {
		refusal_rule_id.clear()
	})

	it('names a line by the rule id noted for its refusal, whatever its prose reads', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue(LANE_BRANCH)
		const directory = path.join(scratch, 'rule-id')

		refusal_rule_id.note(GIT_STATUS_REASON, GIT_STATUS_ID)

		await hook_ledger.record(
			{ hook: HOOK, reason: GIT_STATUS_REASON, raw_payload: BASH_PAYLOAD },
			at(directory),
		)

		expect(JSON.parse(lines_in(directory)[0] ?? '')).toMatchObject({ rule: GIT_STATUS_ID })
	})

	it('names a refusal no rule noted by its prose, as before', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue(LANE_BRANCH)
		const directory = path.join(scratch, 'rule-prose')

		await hook_ledger.record(
			{ hook: HOOK, reason: GIT_STATUS_REASON, raw_payload: BASH_PAYLOAD },
			at(directory),
		)

		expect(JSON.parse(lines_in(directory)[0] ?? '')).toMatchObject({ rule: 'direct git status' })
	})

	it('names the unread-issue notice once, whichever issue it cites', () => {
		const names = [1, 2].map((issue) =>
			hook_ledger.rule_of(
				`⛔ unread issue update: a person updated issue [#${String(issue)}](https://example.test/${String(issue)}) after this run read it:`,
			),
		)

		expect(new Set(names)).toStrictEqual(new Set(['unread issue update']))
	})
})

describe('hook_ledger.record call context', () => {
	it('records the role from the call context environment', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue('6973-lane')
		const directory = path.join(scratch, 'role')

		await hook_ledger.record(
			{ hook: HOOK, reason: BATCHING_REASON, raw_payload: BASH_PAYLOAD },
			{
				directory,
				context: hook_context_fixture.of(scratch, { [agent_session_role.KEY]: CONTEXT_ROLE }),
			},
		)

		expect(JSON.parse(lines_in(directory)[0] ?? '')).toMatchObject({ role: CONTEXT_ROLE })
	})
})

describe('hook_ledger.record payload fields', () => {
	it('keeps the tool and command of a payload whose transcript is null', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue('6587-lane')
		const directory = path.join(scratch, 'null-transcript')
		const raw_payload = `{"tool_name":"Bash","tool_input":{"command":"${COMMAND}"},"transcript_path":null}`

		await hook_ledger.record({ hook: HOOK, reason: BATCHING_REASON, raw_payload }, at(directory))

		expect(JSON.parse(lines_in(directory)[0] ?? '')).toMatchObject({
			tool: 'Bash',
			session: '',
			command: COMMAND,
		})
	})

	it('records the subagent type and id a payload carries, and empty on the main thread', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue('6587-lane')
		const directory = path.join(scratch, 'agent-fields')
		const raw_payload = JSON.stringify({
			transcript_path: TRANSCRIPT,
			agent_type: 'reviewer',
			agent_id: 'a1',
		})
		const refusal = { hook: HOOK, reason: BATCHING_REASON }

		await hook_ledger.record({ ...refusal, raw_payload }, at(directory))
		await hook_ledger.record({ ...refusal, raw_payload: BASH_PAYLOAD }, at(directory))

		const [subagent, main] = lines_in(directory).map((line) => JSON.parse(line) as unknown)

		expect(subagent).toMatchObject({ agent_type: 'reviewer', agent_id: 'a1' })
		expect(main).toMatchObject({ agent_type: '', agent_id: '' })
	})
})

describe('hook_ledger.blocked_reason', () => {
	it('reads the reason a Stop envelope blocks with, and nothing from a notice alone', () => {
		const block = JSON.stringify({ decision: 'block', reason: BATCHING_REASON, systemMessage: 'x' })

		expect(hook_ledger.blocked_reason(block)).toBe(BATCHING_REASON)
		expect(hook_ledger.blocked_reason(JSON.stringify({ systemMessage: 'x' }))).toBeUndefined()
	})
})

describe('hook_ledger.record empty payload', () => {
	it.each(['', '{}', 'not json'])(
		'writes nothing for the payload %j, which names no call',
		async (raw) => {
			vi.mocked(git_spawn.read).mockResolvedValue('6587-lane')
			const directory = path.join(scratch, `empty-${String(raw.length)}`)

			await hook_ledger.record(
				{ hook: HOOK, reason: BATCHING_REASON, raw_payload: raw },
				at(directory),
			)

			expect(existsSync(directory)).toBe(false)
		},
	)

	it('writes a line for a payload naming only its session', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue('6587-lane')
		const directory = path.join(scratch, 'session-only')
		const raw_payload = JSON.stringify({ transcript_path: TRANSCRIPT })

		await hook_ledger.record({ hook: HOOK, reason: BATCHING_REASON, raw_payload }, at(directory))

		expect(lines_in(directory)).toHaveLength(1)
	})

	it('labels a Stop refusal naming no matched rule by its variant', async () => {
		vi.mocked(git_spawn.read).mockResolvedValue('6587-lane')
		const directory = path.join(scratch, 'stop-variant')
		const reason = `${reply_close.TABLE_OPENING}. Add one.`

		await hook_ledger.record({ ...STOP_REFUSAL, reason }, at(directory))

		expect(JSON.parse(lines_in(directory)[0] ?? '')).toMatchObject({
			tool: hook_ledger.STOP_TOOL,
			matched: hook_ledger.matched_of(reason),
		})
		expect(hook_ledger.matched_of(reason)).toMatch(/^your close lists a decision/u)
	})
})

// joshuafolkken/kit#10038: the ledger's empty-label Stop lines predate the `matched` field; every
// written Stop envelope's reason now records a rule and a label.
describe('hook_ledger — a written Stop envelope', () => {
	it.each([
		reply_close.REASON_OPENING,
		reply_close.PENDING_OPENING,
		reply_close.WAITING_OPENING,
		reply_close.TABLE_OPENING,
		reply_close.MARK_OPENING,
	])('records %s off its written envelope with a rule and a label', (opening) => {
		const reason = hook_ledger.blocked_reason(stop_rules.block_envelope(`${opening}.`, 'ja')) ?? ''

		expect(hook_ledger.rule_of(reason)).not.toBe('')
		expect(hook_ledger.matched_of(reason)).not.toBe('')
	})
})

describe('hook_ledger.rule_of', () => {
	it('names a rule by its opening, or the reason head where it has none', () => {
		expect(hook_ledger.rule_of('⛔ pre-gate cut: run it first')).toBe('pre-gate cut')
		expect(hook_ledger.rule_of('turn back')).toBe('turn back')
	})

	it('names every scope line, and an old ledger line its head, session scope', () => {
		const scope = 'session scope'

		expect(hook_ledger.rule_of('Session scope: consultation and operations only; ask')).toBe(scope)
		expect(hook_ledger.rule_of('Session scope: consultation, filing and')).toBe(scope)
		expect(hook_ledger.rule_of(scope)).toBe(scope)
	})
})

function edit_cut_reason(count: number, file: string): string {
	return `⛔ edit cut: ${String(count)} edits to \`${file}\` in a row. Stop.`
}

// The sub-rule a session-scope refusal names (#5793), kept so its count can be broken down.
describe('hook_ledger.matched_of', () => {
	const matched = 'redirect to `/tmp/x.txt`'

	it('reads the matched rule up to its closing full stop', () => {
		const reason = `Session scope: only.${hook_ledger.MATCHED_OPENING}${matched}. Use Edit.`

		expect(hook_ledger.matched_of(reason)).toBe(matched)
		expect(hook_ledger.matched_of(`x${hook_ledger.MATCHED_OPENING}${matched}.`)).toBe(matched)
	})

	it('reads the first sentence after the colon from a reason naming no matched rule', () => {
		expect(hook_ledger.matched_of(BATCHING_REASON)).toBe(BATCHING_VARIANT)
	})

	it('gives each opening of one rule its own label', () => {
		const pending = hook_ledger.matched_of(`${reply_close.PENDING_OPENING}. Wait for it.`)
		const table = hook_ledger.matched_of(`${reply_close.TABLE_OPENING}; add one.`)

		expect(pending).not.toBe('')
		expect(table).not.toBe('')
		expect(pending).not.toBe(table)
	})

	it('reads one label whatever count or path a reason carries', () => {
		const label = 'N edits to <path> in a row'

		expect(hook_ledger.matched_of(edit_cut_reason(3, 'a/b.ts'))).toBe(label)
		expect(hook_ledger.matched_of(edit_cut_reason(12, 'c/d/e.ts'))).toBe(label)
	})

	it('reads none from a reason whose opening names no rule or has no colon', () => {
		expect(hook_ledger.matched_of('held')).toBe('')
		expect(hook_ledger.matched_of('⛔ scoped checks not green on this tree')).toBe('')
	})

	it('caps the label at the rule head', () => {
		expect(hook_ledger.matched_of(`⛔ x: ${'y'.repeat(100)}`)).toHaveLength(hook_ledger.RULE_HEAD)
	})
})

describe('hook_ledger.command_of', () => {
	it('reads the shell line, then the file, capped at 80 characters', () => {
		expect(hook_ledger.command_of({ file_path: '/a.ts' })).toBe('/a.ts')
		expect(hook_ledger.command_of({ command: 'x'.repeat(100) })).toHaveLength(80)
		expect(hook_ledger.command_of(undefined)).toBe('')
	})
})
