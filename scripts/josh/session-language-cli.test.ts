import path from 'node:path'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { no_filing_declaration } from '#scripts/hooks/no-filing-declaration'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { session_language_cli, type LivePorts } from './session-language-cli'

const create_directory = temporary_directory('suite')

const {
	ENV_KEY,
	DEFAULT_SESSION_LANG,
	BOARD_LINE,
	DECLARED_PROGRESS_LINE,
	resolve_session_lang,
	format_line,
	is_run_live,
	prompt_lines,
	print_compact_line,
	print_prompt_lines,
} = session_language_cli

const DEFAULT_RESULT = { lang: DEFAULT_SESSION_LANG, is_default: true }
const ENGLISH_RESULT = { lang: 'en', is_default: false }
const ENGLISH_LINE = `Session language (${ENV_KEY}): en`
const SCOPE_LINE = agent_session_role.scope_line()
// joshuafolkken/kit#9520: a declared turn's scope line carries the no-filing procedure.
const DECLARED_SCOPE_LINE = agent_session_role.scope_line(undefined, undefined, true)
const GIT_DIRECTORY = '/repository/.git'
// Budget for the progress format and investigation scope, injected only while a run is live.
const BOARD_LINE_LIMIT = 300
const DECLARED_PROGRESS_LINE_LIMIT = 520

function ports_of(
	git_directory: string | undefined,
	is_running: (git_directory: string) => boolean,
): LivePorts {
	return { repository_directory: async () => git_directory, is_running }
}

function set_environment(value: string | undefined): void {
	if (value === undefined) Reflect.deleteProperty(process.env, ENV_KEY)
	else process.env[ENV_KEY] = value
}

describe('resolve_session_lang', () => {
	let original: string | undefined

	beforeEach(() => {
		original = process.env[ENV_KEY]
	})

	afterEach(() => {
		set_environment(original)
	})

	// A set value is returned verbatim; because node's `.env` loader defers to the process
	// environment, a value present here is also the one that wins over any file value.
	it('returns the configured value, which wins over any .env file value', () => {
		set_environment('en')

		expect(resolve_session_lang()).toStrictEqual({ lang: 'en', is_default: false })
	})

	// Unset (no `.env` value), empty and whitespace-only all resolve to the ja default.
	it.each([undefined, '', ' '.repeat(3)])('falls back to ja when the variable is %o', (value) => {
		set_environment(value)

		expect(resolve_session_lang()).toStrictEqual(DEFAULT_RESULT)
	})
})

describe('format_line', () => {
	it('states only the language, with no default marker, when set', () => {
		expect(format_line({ lang: 'en', is_default: false })).toBe(`Session language (${ENV_KEY}): en`)
	})

	// The resident `CLAUDE.md` line already names the default, so the hook adds nothing per prompt.
	it('prints nothing for the ja default', () => {
		expect(format_line({ lang: DEFAULT_SESSION_LANG, is_default: true })).toBe('')
	})
})

// After a compaction the turns follow the summary's language, so the `compact` start re-states the
// language even when it is the default.
describe('print_compact_line', () => {
	let original: string | undefined

	beforeEach(() => {
		original = process.env[ENV_KEY]
	})

	afterEach(() => {
		set_environment(original)
		vi.restoreAllMocks()
	})

	it.each([
		[undefined, DEFAULT_SESSION_LANG],
		['en', 'en'],
	])('prints the language line when the variable is %o', (value, lang) => {
		set_environment(value)
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		print_compact_line()

		expect(info.mock.calls).toStrictEqual([[`Session language (${ENV_KEY}): ${lang}`]])
	})
})

// joshuafolkken/kit#3636: the board rule lived only in a document an implementing run reads, so a
// session asked about a run it was not driving never saw it.
describe('prompt_lines design hint (joshuafolkken/kit#9533)', () => {
	it('appends the design hint last', () => {
		const design = 'Design prompt: x'

		expect(prompt_lines(ENGLISH_RESULT, false, { design })).toStrictEqual([
			SCOPE_LINE,
			ENGLISH_LINE,
			design,
		])
	})
})

describe('prompt_lines grant hint (joshuafolkken/kit#9937)', () => {
	it('appends the grant hint after the design hint', () => {
		const design = 'Design prompt: y'
		const grant = "The person's line asks for `pnpm josh release`."

		expect(prompt_lines(ENGLISH_RESULT, false, { design, grant })).toStrictEqual([
			SCOPE_LINE,
			ENGLISH_LINE,
			design,
			grant,
		])
	})
})

describe('prompt_lines', () => {
	it('adds the run:board line while a backlogrun is live', () => {
		expect(prompt_lines(ENGLISH_RESULT, true)).toStrictEqual([SCOPE_LINE, ENGLISH_LINE, BOARD_LINE])
	})

	it('names the command to answer a progress question with', () => {
		expect(BOARD_LINE).toContain('run `pnpm josh run:board --chat`; relay output')
	})

	it('prints the scope and language when no backlogrun is live', () => {
		expect(prompt_lines(ENGLISH_RESULT, false)).toStrictEqual([SCOPE_LINE, ENGLISH_LINE])
	})

	it('still prints the session scope for the ja default', () => {
		expect(prompt_lines(DEFAULT_RESULT, false)).toStrictEqual([SCOPE_LINE])
	})

	it('appends the run:handoff line when the payload asked for one', () => {
		expect(prompt_lines(DEFAULT_RESULT, false, { handoff: 'handoff' })).toStrictEqual([
			SCOPE_LINE,
			'handoff',
		])
	})

	it('prints the run:handoff line the hook payload asks for', async () => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
		const payload = '{"prompt":"fullrun #1","model":"claude-fable-5-1"}'

		await print_prompt_lines(async () => payload)

		expect(info.mock.calls.flat().join('\n')).toContain('pnpm josh run:handoff fullrun')
		info.mockRestore()
	})

	it('appends the no-filing declaration line after the run:handoff line', () => {
		const notes = { handoff: 'handoff', declared: 'declared' }

		expect(prompt_lines(DEFAULT_RESULT, false, notes)).toStrictEqual([
			DECLARED_SCOPE_LINE,
			'handoff',
			'declared',
		])
	})
})

// joshuafolkken/kit#9279: a declared session reports its own work, not the whole board.
const PROGRESS_PROMPT = '進捗'
const TRANSCRIPT_FILE = 'session.jsonl'

function live_lines(transcript_path: string, prompt: string): Array<string> {
	const payload = JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, transcript_path })

	return prompt_lines(DEFAULT_RESULT, true, {
		declared: no_filing_declaration.prompt_line(payload),
	})
}

describe('prompt_lines — progress while no-filing is declared', () => {
	it('replaces the board line while declared and restores it after the end phrase', () => {
		const transcript_path = path.join(create_directory('session-progress-'), TRANSCRIPT_FILE)

		expect(live_lines(transcript_path, PROGRESS_PROMPT)).toStrictEqual([SCOPE_LINE, BOARD_LINE])

		live_lines(transcript_path, no_filing_declaration.DECLARE)
		const declared = live_lines(transcript_path, PROGRESS_PROMPT)

		expect(declared).toContain(DECLARED_PROGRESS_LINE)
		expect(declared).toContain(DECLARED_SCOPE_LINE)
		expect(declared).not.toContain(BOARD_LINE)
		expect(live_lines(transcript_path, no_filing_declaration.END)).toStrictEqual([
			SCOPE_LINE,
			BOARD_LINE,
		])
	})

	it('adds no progress line to a declared session when no backlogrun is live', () => {
		expect(prompt_lines(DEFAULT_RESULT, false, { declared: 'declared' })).toStrictEqual([
			DECLARED_SCOPE_LINE,
			'declared',
		])
	})
})

// joshuafolkken/kit#9520: a one-off no-filing prompt needs the procedure as much as a declaration.
describe('print_prompt_lines — the no-filing procedure', () => {
	it.each([
		['a one-off no-filing prompt', '起票せずに直して', DECLARED_SCOPE_LINE],
		['the end phrase', no_filing_declaration.END, SCOPE_LINE],
		['a plain prompt', PROGRESS_PROMPT, SCOPE_LINE],
	])('prints the matching scope line for %s', async (_name, prompt, expected) => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
		const transcript_path = path.join(create_directory('session-request-'), TRANSCRIPT_FILE)
		const payload = JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, transcript_path })

		await print_prompt_lines(
			async () => payload,
			async () => undefined,
		)

		expect(info.mock.calls.flat()).toContain(expected)
		info.mockRestore()
	})
})

describe('prompt_lines — the declared progress line', () => {
	it('keeps the investigation rule and stays within its bound', () => {
		const investigation = BOARD_LINE.slice(BOARD_LINE.indexOf('For cause or improvement'))

		expect(DECLARED_PROGRESS_LINE).toBe(`${no_filing_declaration.PROGRESS_RULE} ${investigation}`)
		expect(DECLARED_PROGRESS_LINE.length).toBeLessThanOrEqual(DECLARED_PROGRESS_LINE_LIMIT)
	})
})

// joshuafolkken/kit#9076: a session-wide no-filing declaration is restated on every prompt.
describe('print_prompt_lines — the no-filing declaration', () => {
	it('prints the closing-note line for a declaring prompt', async () => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
		const transcript_path = path.join(create_directory('session-lang-'), TRANSCRIPT_FILE)
		const prompt = 'このセッションは起票せずに直して'
		const payload = JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, transcript_path })

		try {
			await print_prompt_lines(
				async () => payload,
				async () => undefined,
			)

			expect(info.mock.calls.flat().join('\n')).toContain(`起票せずに宣言中 — 「${prompt}」`)
		} finally {
			info.mockRestore()
		}
	})
})

// joshuafolkken/kit#7889: a person's prompt answers the confirmations this checkout left open.
describe('print_prompt_lines — confirmation answers', () => {
	it('closes the open confirmations before printing the lines', async () => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
		const answer_open = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)

		try {
			await print_prompt_lines(async () => '{}', answer_open)

			expect(answer_open).toHaveBeenCalledOnce()
		} finally {
			info.mockRestore()
		}
	})
})

// joshuafolkken/kit#9533: a design-request prompt names the design-consultant before the turn starts.
describe('print_prompt_lines — the design hint', () => {
	it.each([
		['設計: layout', true],
		['Issue を整理して', false],
	])('for %s prints the hint: %s', async (prompt, is_hinted) => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		vi.spyOn(agent_session_role, 'is_launched').mockReturnValue(false)
		vi.stubEnv('JOSH_DESIGN_MODEL', undefined)

		try {
			await print_prompt_lines(async () => JSON.stringify({ prompt }))

			expect(info.mock.calls.flat().join('\n').includes('Design request:')).toBe(is_hinted)
		} finally {
			vi.restoreAllMocks()
			vi.unstubAllEnvs()
		}
	})
})

// joshuafolkken/kit#9937: a release line names the exact command before the session spells it.
describe('print_prompt_lines — the grant hint', () => {
	it.each([
		['リリースして', true],
		['ありがとう', false],
	])('for %s prints the exact release command: %s', async (prompt, is_hinted) => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		vi.stubEnv(agent_session_role.KEY, '')

		try {
			await print_prompt_lines(async () => JSON.stringify({ prompt }))

			expect(info.mock.calls.flat().join('\n').includes('asks for `pnpm josh release`')).toBe(
				is_hinted,
			)
		} finally {
			vi.restoreAllMocks()
			vi.unstubAllEnvs()
		}
	})
})

describe('lane child prompt guidance', () => {
	it.each(['claude-fable-5-1', 'gpt-6.1-astra'])(
		'omits consultation handoff guidance for a lane child on %s',
		async (model) => {
			const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
			const child = vi.spyOn(lane_child_marker, 'is_child_of').mockReturnValue(true)

			try {
				await print_prompt_lines(async () => JSON.stringify({ prompt: 'fullrun #1', model }))

				expect(info.mock.calls.flat().join('\n')).not.toContain('Consultation model:')
			} finally {
				child.mockRestore()
				info.mockRestore()
			}
		},
	)
})

// Wording contracts only; actual model responses are checked separately.
describe('board line bound', () => {
	it('limits board-only replies to progress-only questions', () => {
		expect(BOARD_LINE).toContain('for progress-only questions')
		expect(BOARD_LINE).toContain('verbatim in one code block')
	})

	it('requires evidence for cause and improvement questions, including quoted board lines', () => {
		expect(BOARD_LINE).toContain(
			'For cause or improvement questions, investigate state, logs and code',
		)
		expect(BOARD_LINE).toContain('cite evidence and uncertainty, even with quoted board lines')
	})

	it('requires progress and explanation for mixed questions', () => {
		expect(BOARD_LINE).toContain('For mixed questions, do both')
	})

	it('keeps the board line within its bound', () => {
		expect(BOARD_LINE.length).toBeLessThanOrEqual(BOARD_LINE_LIMIT)
	})
})

describe('is_run_live', () => {
	it('asks the existing liveness check about the common git directory', async () => {
		const is_running = vi.fn<(git_directory: string) => boolean>(() => true)

		expect(await is_run_live(ports_of(GIT_DIRECTORY, is_running))).toBe(true)
		expect(is_running).toHaveBeenCalledExactlyOnceWith(GIT_DIRECTORY)
	})

	it('answers false when no run is recorded', async () => {
		expect(await is_run_live(ports_of(GIT_DIRECTORY, () => false))).toBe(false)
	})

	it('answers false outside a git repository', async () => {
		expect(await is_run_live(ports_of(undefined, () => true))).toBe(false)
	})

	// A hook that throws would cost the prompt its language line too.
	it('answers false when the check throws, so the language line still prints', async () => {
		const ports = ports_of(GIT_DIRECTORY, () => {
			throw new Error('unreadable stamp')
		})

		expect(prompt_lines(ENGLISH_RESULT, await is_run_live(ports))).toStrictEqual([
			SCOPE_LINE,
			ENGLISH_LINE,
		])
	})
})
