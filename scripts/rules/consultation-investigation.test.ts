import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { hook_context } from '#scripts/hooks/hook-context'
import { time_hook_transcript } from '#scripts/time-runtime/time-hook-transcript'
import { time_transcript_line } from '#scripts/time-runtime/time-transcript-line'
import { temporary_directory } from '#tools/test/temporary-directory'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agent_model } from './agent-model'
import { consultation_investigation } from './consultation-investigation'
import { delivered_rules } from './delivered-rules'

// joshuafolkken/kit#5351: the consultation main line hands broad investigation to a unit;
// joshuafolkken/kit#6901 tells that line by its launch, so it holds on Opus as on Fable.
// **Both directions matter**: a row silent on a broad call leaves the rate where it was, and one that
// speaks on a narrow check — or in a launched session — refuses a call that already did the right thing.

const FABLE = 'claude-fable-5-1'
const OPUS = 'claude-opus-5-5'
const SONNET = 'claude-sonnet-5-5'
const ASTRA = 'gpt-6.1-astra'
const SOL = 'gpt-6.1-sol'
const NARROW_LIMIT = 200
const BROAD_LIMIT = 201
const ONE_FILE = 'package.json'
const TREE_GREP = 'grep -rn guard scripts'
const GLOB_PATTERN = '**/*.ts'
const PROMPT = 'Find where the guard reads the transcript'
const WORKTREE_FRAME =
	'cd .claude/worktrees/board && node tools/josh/josh-ready.ts run:board --frame --rows 20 --columns 100'
const { ROW, CODEX_ROW } = consultation_investigation
const make_directory = temporary_directory('suite')
const WORK_DIRECTORY = make_directory('consultation-investigation-')

// The suite may run inside a launched lane; a person's consultation session carries no role.
beforeEach(() => {
	vi.stubEnv('JOSH_AGENT_ROLE', '')
})

afterEach(() => {
	vi.unstubAllEnvs()
})

// A transcript of its own per call, its newest assistant entry naming the main line's model.
// Claude Code's placeholder model stands for a transcript that names none.
function transcript_on(model = '<synthetic>'): string {
	const transcript = path.join(WORK_DIRECTORY, `${randomUUID()}.jsonl`)
	const entry = { type: 'assistant', message: { model, content: [] } }

	writeFileSync(transcript, `\n${JSON.stringify(entry)}\n`)

	return transcript
}

function delivered(
	model: string | undefined,
	tool_name: string,
	tool_input: Record<string, unknown>,
): string | undefined {
	const payload = { transcript_path: transcript_on(model), tool_name, tool_input }

	return delivered_rules.delivery(JSON.stringify(payload), Date.now())
}

// A call as a delegated unit's arrives: `agent_id` naming the fork, whose own file — like the parent's —
// names Fable, so only the payload's `agent_id` tells the unit from the main line.
function unit_delivered(
	tool_name: string,
	tool_input: Record<string, unknown>,
): string | undefined {
	const agent_id = randomUUID()
	const transcript_path = transcript_on(FABLE)
	const fork = time_hook_transcript.fork_path(transcript_path, agent_id)
	const entry = { type: 'assistant', message: { model: FABLE, content: [] } }

	mkdirSync(path.dirname(fork), { recursive: true })
	writeFileSync(fork, `\n${JSON.stringify(entry)}\n`)

	return delivered_rules.delivery(
		JSON.stringify({ transcript_path, agent_id, tool_name, tool_input }),
		Date.now(),
	)
}

function codex_delivered(payload_model: string, command: string): string | undefined {
	const payload = {
		transcript_path: transcript_on(),
		tool_name: 'Bash',
		tool_input: { command },
		model: payload_model,
	}

	return delivered_rules.delivery(JSON.stringify(payload), Date.now())
}

function dispatch(input: Record<string, unknown>): Record<string, unknown> {
	return { prompt: PROMPT, run_in_background: false, ...input }
}

const BROAD_CALLS: ReadonlyArray<[string, string, Record<string, unknown>]> = [
	['a `Read` with no limit of a file past the cap', 'Read', { file_path: ONE_FILE }],
	['a `Read` past the cap', 'Read', { file_path: ONE_FILE, limit: BROAD_LIMIT }],
	['a recursive grep of a directory', 'Bash', { command: TREE_GREP }],
	['a `Glob`', 'Glob', { pattern: GLOB_PATTERN }],
	['a `Grep` with no path', 'Grep', { pattern: 'guard' }],
]

describe('consultation-investigation — a Fable main line', () => {
	it.each([
		...BROAD_CALLS,
		['a general-purpose unit on Fable', 'Agent', dispatch({ model: 'fable' })],
	])('refuses %s', (_case, tool, input) => {
		expect(delivered(FABLE, tool, input)).toBe(ROW.reason)
	})

	it.each(['claude-fable-5-2', 'claude-fable-9-9'])('refuses a tree grep on %s', (model) => {
		expect(delivered(model, 'Bash', { command: TREE_GREP })).toBe(ROW.reason)
	})

	it.each([
		['a `Read` within the cap', 'Read', { file_path: ONE_FILE, limit: NARROW_LIMIT }],
		['a grep of one file', 'Bash', { command: `grep -n guard ${ONE_FILE}` }],
		['a `Grep` of one file', 'Grep', { pattern: 'guard', path: ONE_FILE }],
		[
			'an investigator on opus',
			'Agent',
			dispatch({ subagent_type: 'investigator', model: 'opus' }),
		],
		[
			'an investigator on its definition model',
			'Agent',
			dispatch({ subagent_type: 'investigator' }),
		],
	])('lets %s through', (_case, tool, input) => {
		expect(delivered(FABLE, tool, input)).toBeUndefined()
	})

	it('refuses a general-purpose unit with no model, `agent-model` speaking first', () => {
		const input = dispatch({ subagent_type: 'general-purpose' })

		expect(delivered(FABLE, 'Agent', input)).toBe(agent_model.AGENT_MODEL_REASON)
	})
})

describe('consultation-investigation — the reason', () => {
	it('names the model the investigator dispatches on and a narrow example', () => {
		expect(ROW.reason).toContain('on `sonnet`')
		expect(ROW.reason).toContain(`<= ${String(NARROW_LIMIT)} lines`)
	})

	it('names a whole-file `Read` within the cap as narrow (#5804)', () => {
		expect(ROW.reason).toContain('`Read` of a file or an `offset` / `limit` range')
	})

	it('names the board frame render as the way to read a terminal UI change (#9215)', () => {
		expect(ROW.reason).toContain('run:board --frame')
	})

	it('scores an investigator dispatch as keeping the rule', () => {
		const call = { name: 'Agent', input: { subagent_type: 'investigator' } }

		expect(ROW.keeps?.(call, [call], [call])).toBe(true)
	})

	// The hook loads `.env` after the rows are imported, so the model is read at delivery.
	it('names an investigation model set after import', () => {
		vi.stubEnv('JOSH_INVESTIGATION_MODEL', OPUS)

		expect(ROW.reason).toContain(OPUS)
	})
})

// A unit or a reviewer has no `Agent` tool, so the remedy is not theirs to take.
describe('consultation-investigation — a session that cannot dispatch', () => {
	const glob = { name: 'Glob', input: { pattern: GLOB_PATTERN } }
	const tail = `\n${JSON.stringify({ type: 'assistant', message: { model: FABLE } })}\n`

	function is_satisfied(is_unit: boolean): boolean | undefined {
		const context = hook_context.from_process()

		return ROW.already_satisfied?.(tail, glob, { transcript: '', now_ms: 0, is_unit, context })
	}

	it('refuses the Fable main line', () => {
		expect(is_satisfied(false)).toBe(false)
	})

	it('stands down inside a delegated unit', () => {
		expect(is_satisfied(true)).toBe(true)
	})

	it('stands down on a payload naming a unit', () => {
		expect(unit_delivered('Glob', glob.input)).toBeUndefined()
	})

	it('stands down in a reviewer session', () => {
		vi.stubEnv('JOSH_AGENT_ROLE', 'reviewer')

		expect(is_satisfied(false)).toBe(true)
	})
})

// joshuafolkken/kit#6901: the default consultation main line is Opus, the same model a lane runs on.
describe('consultation-investigation — the Opus consultation main line', () => {
	it.each(BROAD_CALLS)('refuses %s on Opus', (_case, tool, input) => {
		expect(delivered(OPUS, tool, input)).toBe(ROW.reason)
	})

	it('lets an investigator dispatch through', () => {
		expect(delivered(OPUS, 'Agent', dispatch({ subagent_type: 'investigator' }))).toBeUndefined()
	})

	it('lets a design-consultant unit on Fable through', () => {
		const input = dispatch({ subagent_type: 'design-consultant' })

		expect(delivered(OPUS, 'Agent', input)).toBeUndefined()
	})

	// joshuafolkken/kit#9215: the main line reads a producer worktree's terminal UI change itself.
	it('lets a board frame render in a worktree through', () => {
		expect(delivered(OPUS, 'Bash', { command: WORKTREE_FRAME })).toBeUndefined()
	})

	it.each(['node tools/josh/josh-ready.ts run:board', 'node -e "console.log(1)"'])(
		'still refuses %s',
		(command) => {
			expect(delivered(OPUS, 'Bash', { command })).toBe(ROW.reason)
		},
	)
})

// joshuafolkken/kit#9981: a search locating files only stays in the window the `investigation` guard
// counts — 2 search turns — so the 3rd is refused; a tree search printing content never passes.
const LOCATE = 'grep -rl guard scripts | head'
const SEARCH_MINUTES = 3
const { BRANCH, result_line, turn_call_line } = time_transcript_fixture

function search_turns(count: number, prior: string): Array<string> {
	return Array.from({ length: count }, (_unused, turn) => {
		const minute = turn * SEARCH_MINUTES
		const id = `search-${String(minute)}`
		const call = { name: 'Bash', input: { command: prior } }

		return [
			turn_call_line(minute, `message-${String(minute)}`, id, call),
			result_line(minute + 1, BRANCH, id),
		]
	}).flat()
}

function delivered_after(searches: number, command: string, prior = TREE_GREP): string | undefined {
	const transcript = path.join(WORK_DIRECTORY, `${randomUUID()}.jsonl`)
	const entry = { type: 'assistant', message: { model: OPUS, content: [] } }

	writeFileSync(transcript, [...search_turns(searches, prior), JSON.stringify(entry)].join('\n'))
	const payload = { transcript_path: transcript, tool_name: 'Bash', tool_input: { command } }

	return delivered_rules.delivery(JSON.stringify(payload), Date.now())
}

describe('consultation-investigation — a locating search within the search-turn window', () => {
	it.each([0, 1])('lets it through after %i search turns', (searches) => {
		expect(delivered_after(searches, LOCATE)).toBeUndefined()
	})

	it('refuses the 3rd search turn, the `investigation` guard count reused', () => {
		expect(delivered_after(2, LOCATE)).toBe(ROW.reason)
	})

	it('counts the locating searches themselves toward the window', () => {
		expect(delivered_after(2, LOCATE, LOCATE)).toBe(ROW.reason)
	})

	it('refuses a tree search printing content from the first', () => {
		expect(delivered_after(0, TREE_GREP)).toBe(ROW.reason)
	})

	it('names the locating search as narrow in the reason', () => {
		expect(ROW.reason).toContain('`-l` locating ≤2 search turns')
		expect(CODEX_ROW.reason).not.toContain('`-l` locating')
	})

	it('keeps the Codex row refusing a locating search', () => {
		expect(codex_delivered(ASTRA, LOCATE)).toBe(CODEX_ROW.reason)
	})
})

describe('consultation-investigation — a launched session or another main line', () => {
	it.each(['worker', 'scheduler'])('lets every broad call through in a %s session', (role) => {
		vi.stubEnv('JOSH_AGENT_ROLE', role)

		expect(delivered(OPUS, 'Read', { file_path: ONE_FILE })).toBeUndefined()
		expect(delivered(FABLE, 'Glob', { pattern: GLOB_PATTERN })).toBeUndefined()
	})

	it.each([
		['the investigation model', SONNET],
		['a model below the investigation rate', 'claude-haiku-4-5'],
		['an unnamed model', undefined],
	])('lets every broad call through on %s', (_case, model) => {
		expect(delivered(model, 'Read', { file_path: ONE_FILE })).toBeUndefined()
		expect(delivered(model, 'Bash', { command: TREE_GREP })).toBeUndefined()
		expect(delivered(model, 'Glob', { pattern: GLOB_PATTERN })).toBeUndefined()
	})
})

describe('consultation-investigation-codex — a Codex main line', () => {
	it('refuses a recursive grep on Astra', () => {
		expect(codex_delivered(ASTRA, TREE_GREP)).toBe(CODEX_ROW.reason)
	})

	it('lets a recursive grep through on Sol', () => {
		expect(codex_delivered(SOL, TREE_GREP)).toBeUndefined()
	})

	it('names a Codex subagent on Sol', () => {
		expect(CODEX_ROW.reason).toContain(`a Codex subagent on \`${SOL}\``)
	})
})

// The ledger names a refusal by its opening, so the provider, not the model, tells the rows apart;
// the opening each row led with before still counts its old refusals.
describe('consultation-investigation — the opening', () => {
	it.each([
		[ROW, 'Claude', `consultation investigation → an \`investigator\` on \`${SONNET}\``],
		[CODEX_ROW, 'Codex', `consultation investigation → a Codex subagent on \`${SOL}\``],
	])('opens %# with its provider and keeps the former label', (row, label, former_label) => {
		const former = (row.former_reasons ?? []).map((reason) =>
			time_transcript_line.guard_from_refusal(reason),
		)

		expect(row.reason.startsWith(`⛔ consultation investigation (${label}): `)).toBe(true)
		expect(former).toStrictEqual([former_label])
	})
})
