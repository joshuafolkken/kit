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
const RELEASE_GRANT = '`リリースして` or `release`'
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

describe('person-instructed release in Japanese', () => {
	it.each([
		'リリースして',
		'リリースしてください',
		'リリースお願い',
		'リリースお願いします',
		'OK、リリースして',
		'はい、リリースお願いします',
		'4 リリースして',
		'4 リリースお願いします',
		'4 をリリースして',
		'リリースして！',
		'リリースしてください。',
		'`x` は見た\nリリースして',
	])('grants the release under the Japanese prompt %j', (prompt) => {
		expect(verdict({ prompts: [prompt] })).toBeUndefined()
	})

	it.each([
		'リリースしてもいい？',
		'リリースしてから確認',
		'リリースしてはだめ',
		'リリースしないで',
		'明日リリースして',
		'CI が通ったらリリースして',
		'#4 リリースして',
		'「リリースして」',
		'リリースして「はいけない」',
		'> リリースして',
	])('refuses the release under the Japanese prompt %j', (prompt) => {
		expect(verdict({ prompts: [prompt] })).toContain(SHARED_WRITE)
	})
})

// Two asks on one line grant neither.
const BOTH_ASKS = 'merge 9901 and release'
const ENGLISH_RELEASE_ASKS = [
	'release',
	'Release',
	'release.',
	'please release',
	'release please',
	'release it',
	'release now',
	'ok release',
	'ok, please release',
	'go ahead and release',
	'yes go ahead and release',
	RELEASE,
	`  ${RELEASE}  `,
	'release！',
	`読んだ\n${RELEASE}`,
]
const ENGLISH_RELEASE_REFUSED = [
	"don't release",
	'never release',
	'should I release?',
	'release?',
	'could you release',
	'release after tests pass',
	'release tomorrow',
	'release notes look wrong',
	'release is broken',
	'tests pass. release',
	'looks good, release',
	'ship it',
	'publish',
	'lgtm',
	"please 'do not' release",
	BOTH_ASKS,
	`\`${RELEASE}\` を実行してよい?`,
	`${RELEASE} --dry-run`,
	`> ${RELEASE}`,
]

describe('person-instructed release in English', () => {
	it.each(ENGLISH_RELEASE_ASKS)('grants the release under the English prompt %j', (prompt) => {
		expect(verdict({ prompts: [prompt] })).toBeUndefined()
	})

	it.each(ENGLISH_RELEASE_REFUSED)('refuses the release under the English prompt %j', (prompt) => {
		expect(verdict({ prompts: [prompt] })).toContain(SHARED_WRITE)
	})

	// A fenced command is shown, not typed as an instruction.
	it('refuses the release command inside a fenced block', () => {
		expect(verdict({ prompts: [`\`\`\`\n${RELEASE}\n\`\`\``] })).toContain(SHARED_WRITE)
	})

	it('names one allowed form per language in the refusal', () => {
		expect(verdict({ prompts: ['lgtm'] })).toContain(RELEASE_GRANT)
	})
})

describe('person-instructed release on the main line', () => {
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

	// The send-back label is plain text: typed by the person or written by the hook, it opens a turn
	// with no grant, and the earlier line does not carry over.
	it.each([
		['a person-typed send-back label', 'Stop hook feedback: release'],
		['a real Stop-hook send-back', 'Stop hook feedback:\n⛔ reply-close: close on the next step'],
	])('refuses the release in a turn %s opened', (_name, send_back) => {
		expect(verdict({ prompts: [RELEASE, send_back] })).toContain(SHARED_WRITE)
	})

	it.each([`${RELEASE} && git push`, `${RELEASE}\nrm x`, `${RELEASE} --yes`])(
		'refuses another command %j under the instructing line',
		(command) => {
			expect(verdict({ command })).toBeDefined()
		},
	)
})

const MERGE_COMMAND = 'pnpm josh pr:human-merge'
const MERGE_LINE = '9901 マージして'
const MERGE = `${MERGE_COMMAND} 9901 --prompted-at ${TIMESTAMP}`
const MERGE_WRITE = '`josh pr:human-merge`, a shared-state write'

function merge_verdict(call: Call): string | undefined {
	return verdict({ prompts: [MERGE_LINE], command: MERGE, ...call })
}

const JAPANESE_MERGE_ASKS = [
	MERGE_LINE,
	'#9901 マージして',
	'マージして 9901',
	'はい、#9901 をマージお願いします',
	'PR 9901 をマージしてください。',
	'うん 9901 マージして!',
	'９９０１ マージして',
	'＃９９０１ マージしてください',
	'PR#9901 マージお願いします',
	'9901をマージして',
	`読んだ\n  ${MERGE_LINE}  `,
]

describe('person-instructed human merge in Japanese', () => {
	it.each(JAPANESE_MERGE_ASKS)('grants the merge under the Japanese prompt %j', (prompt) => {
		expect(merge_verdict({ prompts: [prompt] })).toBeUndefined()
	})

	it.each([
		'4 マージして',
		'4 9901 マージして',
		'9901 と 9902 マージして',
		'9901 と 9902 をマージして',
		'#9900 は後で、9901 をマージして',
		'15 の PR 9901 マージして',
		'CI が通ったら 9901 をマージして',
		'3つの PR をマージして',
		'3件のうち 9901 マージして',
		'v1.2.3 の 9901 マージして',
		'9901 マージして 9901',
		'12/17 に 9901 マージして',
		'9901 マージしてもいい？',
		'9901 マージして?',
		'マージして',
		'09901 マージして',
		'abc9901 マージして',
		'#9902 9901 マージして',
		'「9901 マージして」',
		'9901 マージして「はだめ」',
		`> ${MERGE_LINE}`,
	])('refuses the merge under the Japanese prompt %j', (prompt) => {
		expect(merge_verdict({ prompts: [prompt] })).toContain(MERGE_WRITE)
	})
})

describe('person-instructed human merge in English', () => {
	it.each([
		'merge 9901',
		'Merge #9901',
		'merge PR 9901',
		'merge pr #9901',
		'please merge 9901',
		'merge 9901 please',
		'ok merge #9901',
		'go ahead and merge 9901',
	])('grants the merge under the English prompt %j', (prompt) => {
		expect(merge_verdict({ prompts: [prompt] })).toBeUndefined()
	})

	it.each([
		'do not merge 9901',
		'merge 9901?',
		'can you merge 9901?',
		'merge 9901 if CI is green',
		'merge 9901 and 9902',
		BOTH_ASKS,
		'merge',
		'merge it',
		'merge the PR',
		'merge 9902',
		'merge 09901',
		'`merge #9901`',
		'> merge #9901',
	])('refuses the merge under the English prompt %j', (prompt) => {
		expect(merge_verdict({ prompts: [prompt] })).toContain(MERGE_WRITE)
	})
})

describe('person-instructed human merge bound to the prompt time', () => {
	it('refuses a time other than this turn’s prompt', () => {
		const command = `${MERGE_COMMAND} 9901 --prompted-at 2026-12-17T00:00:01.000Z`

		expect(merge_verdict({ command })).toContain(MERGE_WRITE)
	})

	it('names the prompt time and one allowed form per language in the refusal', () => {
		const refusal = merge_verdict({ prompts: ['マージして'] })

		expect(refusal).toContain('`<N> マージして` or `merge <N>`')
		expect(refusal).toContain(`${MERGE_COMMAND} <N> --prompted-at ${TIMESTAMP}`)
	})

	it('names no time when no line of the person’s is in the turn', () => {
		expect(merge_verdict({ lines: [HAND_BACK] })).toContain('No dated line the person typed')
	})
})

const QUEUED_TIME = '2026-12-17T00:05:00.000Z'
const NOTICE_KIND = 'task-notification'

// A message the person sent mid-turn: the harness writes it as a `queued_command` attachment line.
function queued_line(prompt: string, origin: object | undefined): string {
	const attachment = { type: 'queued_command', prompt, ...(origin !== undefined && { origin }) }

	return JSON.stringify({ type: 'attachment', timestamp: QUEUED_TIME, attachment })
}

const QUEUED_MERGE = `${MERGE_COMMAND} 9901 --prompted-at ${QUEUED_TIME}`
const HUMAN = { kind: 'human' }

describe('person-instructed human merge sent mid-turn', () => {
	it('grants the merge bound to the queued line’s own time', () => {
		const lines = [queued_line(MERGE_LINE, HUMAN)]

		expect(merge_verdict({ prompts: ['読んで'], lines, command: QUEUED_MERGE })).toBeUndefined()
	})

	it('refuses the merge bound to the opener’s time when only the queued line asks', () => {
		expect(
			merge_verdict({ prompts: ['読んで'], lines: [queued_line(MERGE_LINE, HUMAN)] }),
		).toContain(MERGE_WRITE)
	})

	it('names the queued line’s time in the refusal', () => {
		const lines = [queued_line(MERGE_LINE, HUMAN)]
		const refusal = merge_verdict({ prompts: ['読んで'], lines, command: `${MERGE_COMMAND} 9901` })

		expect(refusal).toContain(`--prompted-at ${QUEUED_TIME}`)
	})

	it.each([
		['peer', { kind: 'peer' }],
		['coordinator', { kind: 'coordinator' }],
		['unclassified', { kind: 'unclassified' }],
		[NOTICE_KIND, { kind: NOTICE_KIND }],
		['a missing origin', undefined],
	])('refuses a queued merge line of %s', (_name, origin) => {
		const lines = [queued_line(MERGE_LINE, origin)]

		expect(merge_verdict({ prompts: ['読んで'], lines, command: QUEUED_MERGE })).toContain(
			MERGE_WRITE,
		)
	})
})

describe('person-instructed release sent mid-turn', () => {
	it.each([
		['a hand-back', HAND_BACK],
		['a send-back', prompt_line('Stop hook feedback: x')],
	])('grants the release from a queued line in a turn %s opened', (_name, opener) => {
		expect(
			verdict({ prompts: ['読んで'], lines: [opener, queued_line('リリースして', HUMAN)] }),
		).toBeUndefined()
	})

	it('refuses a queued release line of an earlier turn', () => {
		const lines = [queued_line('リリースして', HUMAN), prompt_line('ありがとう')]

		expect(verdict({ prompts: ['読んで'], lines })).toContain(SHARED_WRITE)
	})
})

describe('person-instructed human merge on the main line', () => {
	it('refuses the merge line of an earlier turn', () => {
		expect(merge_verdict({ prompts: [MERGE_LINE, 'ありがとう'] })).toContain(MERGE_WRITE)
	})

	it('refuses the merge in a turn a send-back opened', () => {
		const prompts = [MERGE_LINE, 'Stop hook feedback: merge 9901']

		expect(merge_verdict({ prompts })).toContain(MERGE_WRITE)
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
		`${MERGE_COMMAND} 9902 --prompted-at ${TIMESTAMP}`,
		`${MERGE_COMMAND} 9901`,
		`${MERGE_COMMAND} 9901 --sha ${'a'.repeat(40)}`,
		`${MERGE} --yes`,
		`${MERGE_COMMAND} --prompted-at ${TIMESTAMP} 9901`,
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

const EXACT_FORM = 'Run the command alone, exactly in that form'

describe('person-instructed release in an appended form', () => {
	it.each([`${RELEASE} 2>&1`, `cd /tmp/consumer && ${RELEASE}`, `${RELEASE} | tail -5`])(
		'refuses %j and says to run it again exactly',
		(command) => {
			const refusal = verdict({ command })

			expect(refusal).toContain(SHARED_WRITE)
			expect(refusal).toContain(RELEASE_GRANT)
			expect(refusal).toContain(EXACT_FORM)
		},
	)

	it('gives another command that starts with the release command no release hint', () => {
		const refusal = verdict({ command: `${RELEASE}:github` })

		expect(refusal).toBeDefined()
		expect(refusal).not.toContain(RELEASE_GRANT)
	})

	it('names no appended form for the exact command refused in a turn without the line', () => {
		const refusal = verdict({ prompts: ['ありがとう'] })

		expect(refusal).toContain(RELEASE_GRANT)
		expect(refusal).not.toContain(EXACT_FORM)
	})

	it('names the merge form and the exact run for an appended merge', () => {
		const refusal = merge_verdict({ command: `cd /tmp/consumer && ${MERGE} 2>&1` })

		expect(refusal).toContain(`--prompted-at ${TIMESTAMP}`)
		expect(refusal).toContain(EXACT_FORM)
	})
})

function prompt_hint(prompt: string, role = ''): string {
	return person_instruction.prompt_hint(JSON.stringify({ prompt }), context(role).env)
}

describe('person-instruction prompt hint', () => {
	it.each(['リリースして', 'release', 'OK、リリースお願いします'])(
		'names the exact release command for %j',
		(prompt) => {
			const hint = prompt_hint(prompt)

			expect(hint).toContain(`\`${RELEASE}\``)
			expect(hint).toContain(EXACT_FORM)
		},
	)

	it.each([MERGE_LINE, 'merge #9901', 'マージして PR 9901'])(
		'names the exact merge command for %j',
		(prompt) => {
			expect(prompt_hint(prompt)).toContain(`\`${MERGE_COMMAND} 9901 --prompted-at <time>\``)
		},
	)

	it.each(['ありがとう', 'リリースした？', '`pnpm josh release` は何をする？', BOTH_ASKS, '{}'])(
		'gives nothing for %j',
		(prompt) => {
			expect(prompt_hint(prompt)).toBe('')
		},
	)

	it('gives nothing to a launched session', () => {
		expect(prompt_hint('リリースして', 'scheduler')).toBe('')
	})

	it('gives nothing for a payload with no prompt', () => {
		expect(person_instruction.prompt_hint('{}', context('').env)).toBe('')
	})
})
