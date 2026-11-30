import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { temporary_directory } from '#tools/test/temporary-directory'
import { vi } from 'vitest'
import type { HookContext } from './hook-context'
import { implementation_authority } from './implementation-authority'
import { no_filing_declaration } from './no-filing-declaration'

const RUNTIME_FILE = 'scripts/example.ts'
const REFUSED = 'Implementation refused before execution'
const create_directory = temporary_directory('suite')
// The importing suite's own temp root, so no path is shared with a concurrent suite.
const ROOT = create_directory('authority-producer-')
// joshuafolkken/kit#8973: the producer is dispatched into a Claude Code worktree under the checkout,
// and its hooks run there.
const WORKTREE = path.join(ROOT, '.claude', 'worktrees', 'producer-w1')

const PLAIN = 'ボタンを作って'
const TIMESTAMP = '2026-11-18T00:00:00.000Z'
const PRODUCER = { agent_id: 'a1', agent_type: 'producer' }
const FROZEN_INSTALL = 'pnpm install --frozen-lockfile'

const TOOL_USE_ID = 'toolu_producer'
// The consultation's Agent call that dispatched the producer (joshuafolkken/kit#8248).
const DISPATCH = JSON.stringify({
	type: 'assistant',
	timestamp: TIMESTAMP,
	message: { content: [{ type: 'tool_use', id: TOOL_USE_ID, name: 'Agent', input: {} }] },
})

const LAUNCHED: { tool_use_id?: string } = { tool_use_id: TOOL_USE_ID }

interface ShellCall {
	readonly transcript_path: string
	readonly command: string
	readonly unit?: object
	readonly cwd?: string
}

function prompt_line(content: unknown): string {
	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message: { role: 'user', content } })
}

// A parent transcript, with the harness's launch record for `PRODUCER` naming `tool_use_id`, or none.
function transcript(lines: Array<string>, { tool_use_id } = LAUNCHED): string {
	const directory = create_directory('authority-transcript-')
	const file_path = path.join(directory, 'session.jsonl')
	const subagents = path.join(directory, 'session', 'subagents')

	writeFileSync(file_path, `${lines.join('\n')}\n`)
	if (tool_use_id === undefined) return file_path
	mkdirSync(subagents, { recursive: true })
	writeFileSync(
		path.join(subagents, 'agent-a1.meta.json'),
		JSON.stringify({ toolUseId: tool_use_id }),
	)

	return file_path
}

function under(prompt: string): string {
	return transcript([prompt_line(prompt), DISPATCH])
}

// joshuafolkken/kit#9076: a session's no-filing declaration grants what the phrase would.
function declare(transcript_path: string, prompt: string = no_filing_declaration.DECLARE): string {
	no_filing_declaration.update(
		JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, transcript_path }),
	)

	return transcript_path
}

function subagent_payload(
	transcript_path: string,
	unit: object,
	tool_name = 'Edit',
	file_path = RUNTIME_FILE,
): string {
	const tool_input =
		tool_name === 'Bash' ? { command: `printf x > ${file_path}` } : { file_paths: [file_path] }

	return JSON.stringify({ tool_name, tool_input, transcript_path, ...unit })
}

function context_at(cwd: string): HookContext {
	return { cwd, env: process.env, ancestry: () => new Set() }
}

// The scheduler's verdict — the interactive main line a no-filing request reaches.
function verdict(transcript_path: string, unit: object, tool_name = 'Edit'): string | undefined {
	vi.stubEnv(agent_session_role.KEY, 'scheduler')

	return implementation_authority.reason(
		subagent_payload(transcript_path, unit, tool_name),
		context_at(WORKTREE),
	)
}

function shell_at({
	transcript_path,
	command,
	unit = PRODUCER,
	cwd = WORKTREE,
}: ShellCall): string | undefined {
	vi.stubEnv(agent_session_role.KEY, 'scheduler')
	const payload = { tool_name: 'Bash', tool_input: { command }, transcript_path, cwd, ...unit }

	return implementation_authority.reason(JSON.stringify(payload), context_at(ROOT))
}

const implementation_authority_fixture = {
	DISPATCH,
	FROZEN_INSTALL,
	PLAIN,
	PRODUCER,
	REFUSED,
	ROOT,
	RUNTIME_FILE,
	TIMESTAMP,
	WORKTREE,
	context_at,
	declare,
	prompt_line,
	shell_at,
	subagent_payload,
	transcript,
	under,
	verdict,
}

export { implementation_authority_fixture, type ShellCall }
