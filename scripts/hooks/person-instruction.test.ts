import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HookContext } from './hook-context'
import { implementation_authority } from './implementation-authority'
import { person_instruction } from './person-instruction'

const create_directory = temporary_directory('suite')
const RELEASE = 'pnpm josh release'
const TIMESTAMP = '2026-12-17T00:00:00.000Z'
const SHARED_WRITE = '`josh release`, a shared-state write'
const SUBAGENT = { agent_id: 'a1', agent_type: 'general-purpose' }
const HAND_BACK = JSON.stringify({
	type: 'user',
	timestamp: TIMESTAMP,
	origin: { kind: 'peer' },
	message: { role: 'user', content: 'done' },
})

interface Call {
	// The person's prompts on the transcript, oldest first; `undefined` leaves no transcript file.
	readonly prompts?: ReadonlyArray<string> | undefined
	readonly lines?: ReadonlyArray<string>
	readonly command?: string
	readonly unit?: object
	readonly role?: string
}

afterEach(() => {
	vi.unstubAllEnvs()
})

function prompt_line(content: string): string {
	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message: { role: 'user', content } })
}

function transcript(call: Call): string {
	const file_path = path.join(create_directory('person-instruction-'), 'session.jsonl')
	const { prompts, lines = [] } = call
	if (prompts === undefined) return file_path
	const body = [...prompts.map((prompt) => prompt_line(prompt)), ...lines]

	writeFileSync(file_path, `${body.join('\n')}\n`)

	return file_path
}

function payload(call: Call): string {
	const transcript_path = transcript({ prompts: [RELEASE], ...call })
	const tool_input = { command: call.command ?? RELEASE }

	return JSON.stringify({ tool_name: 'Bash', tool_input, transcript_path, ...call.unit })
}

function context(role: string): HookContext {
	return { cwd: process.cwd(), env: { [agent_session_role.KEY]: role }, ancestry: () => new Set() }
}

function verdict(call: Call): string | undefined {
	const role = call.role ?? ''

	vi.stubEnv(agent_session_role.KEY, role)

	return implementation_authority.reason(payload(call), context(role))
}

describe('person-instructed release on the main line', () => {
	it.each([RELEASE, `リリースして\n${RELEASE}`, `  ${RELEASE}  `])(
		'grants the release under the prompt %j',
		(prompt) => {
			expect(verdict({ prompts: [prompt] })).toBeUndefined()
		},
	)

	it.each([
		`\`${RELEASE}\` を実行してよい?`,
		`${RELEASE} --dry-run`,
		'リリースして',
		`> ${RELEASE}`,
	])('refuses the release under the prompt %j', (prompt) => {
		expect(verdict({ prompts: [prompt] })).toContain(SHARED_WRITE)
	})

	it('refuses with no prompt of the person’s on the transcript', () => {
		expect(verdict({ prompts: [] })).toContain(SHARED_WRITE)
	})

	it('refuses when the transcript is missing', () => {
		expect(verdict({ prompts: undefined })).toContain(SHARED_WRITE)
	})

	it('refuses a turn a subagent’s hand-back opened after the person’s line', () => {
		expect(verdict({ lines: [HAND_BACK] })).toContain(SHARED_WRITE)
	})

	it('refuses an earlier turn’s line once the person prompts again', () => {
		expect(verdict({ prompts: [RELEASE, 'ありがとう'] })).toContain(SHARED_WRITE)
	})

	it.each([`${RELEASE} && git push`, `${RELEASE}\nrm x`, `${RELEASE} --yes`])(
		'refuses another command %j under the instructing line',
		(command) => {
			expect(verdict({ command })).toBeDefined()
		},
	)
})

const HEAD = 'a'.repeat(40)
const MERGE_LINE = 'merge #42'
const MERGE = `pnpm josh pr:human-merge 42 --sha ${HEAD}`
const MERGE_WRITE = '`josh pr:human-merge`, a shared-state write'

function merge_verdict(call: Call): string | undefined {
	return verdict({ prompts: [MERGE_LINE], command: MERGE, ...call })
}

describe('person-instructed human merge on the main line', () => {
	it.each([MERGE_LINE, `読んだ\n${MERGE_LINE}`, `  ${MERGE_LINE}  `])(
		'grants the merge under the prompt %j',
		(prompt) => {
			expect(merge_verdict({ prompts: [prompt] })).toBeUndefined()
		},
	)

	it.each([
		'merge #43',
		'merge #042',
		'merge 42',
		'Merge #42',
		`\`${MERGE_LINE}\``,
		`> ${MERGE_LINE}`,
		`${MERGE_LINE} してよい?`,
		`"${MERGE_LINE}"`,
	])('refuses the merge under the prompt %j', (prompt) => {
		expect(merge_verdict({ prompts: [prompt] })).toContain(MERGE_WRITE)
	})

	it('refuses the merge line of an earlier turn', () => {
		expect(merge_verdict({ prompts: [MERGE_LINE, 'ありがとう'] })).toContain(MERGE_WRITE)
	})

	it('refuses the merge when a hand-back opened the turn', () => {
		expect(merge_verdict({ lines: [HAND_BACK] })).toContain(MERGE_WRITE)
	})

	it('refuses the merge from a subagent', () => {
		expect(merge_verdict({ unit: SUBAGENT })).toContain(MERGE_WRITE)
	})
})

describe('person-instructed human merge of another command', () => {
	it.each([
		`pnpm josh pr:human-merge 43 --sha ${HEAD}`,
		'pnpm josh pr:human-merge 42',
		'pnpm josh pr:human-merge 42 --sha abc',
		`pnpm josh pr:human-merge 42 --sha ${HEAD} --yes`,
		`pnpm josh pr:human-merge --sha ${HEAD} 42`,
		`${MERGE} && git push`,
	])('refuses the command %j under the person’s line', (command) => {
		expect(merge_verdict({ command })).toBeDefined()
	})

	it('does not let the merge line grant the release', () => {
		expect(verdict({ prompts: [MERGE_LINE] })).toContain(SHARED_WRITE)
	})
})

describe('person-instructed release outside the main line', () => {
	it('refuses a subagent’s call under the person’s line', () => {
		expect(verdict({ unit: SUBAGENT })).toContain(SHARED_WRITE)
	})

	it('does not grant a launched scheduler', () => {
		expect(person_instruction.grants(payload({}), context('scheduler').env)).toBe(false)
		expect(verdict({ role: 'scheduler' })).toContain(SHARED_WRITE)
	})

	it('leaves a worker lane unscoped, as before', () => {
		expect(verdict({ prompts: [], role: 'worker' })).toBeUndefined()
	})

	// The hook leaves a worker unscoped, so `pr-human-merge.test.ts` pins the command's own refusal.
	it('grants no human merge to a worker', () => {
		const call = payload({ prompts: [MERGE_LINE], command: MERGE })

		expect(person_instruction.grants(call, context('worker').env)).toBe(false)
	})
})
