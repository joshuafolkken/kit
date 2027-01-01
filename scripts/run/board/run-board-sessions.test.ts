import { mkdirSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { cost_transcript } from '#scripts/cost-runtime/cost-transcript'
import { MS_PER_MINUTE, MS_PER_SECOND } from '#scripts/lib/timeouts'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_sessions, type AgentSession } from './run-board-sessions'

// The sessions the 🤖 agents section draws, read from Claude Code's own records: which are left out —
// idle, dead, another checkout's, a record of another shape — and which of their agents still run.

const create_directory = temporary_directory('suite')
const ROOT = '/work/kit'
const NOW = Date.parse('2026-12-20T10:00:00.000Z')
const LIVE_MS = 15 * MS_PER_MINUTE
const STARTED = NOW - 60 * MS_PER_MINUTE
const LIVE_PID = 101
const DEAD_PID = 102
const SESSION_ID = '0a1b2c3d-1111-2222-3333-444455556666'
const SHORT_NAME = 'session 0a1b2c3d'
const NAME = 'kit-main'
const PLUGIN_TYPE = 'kit:producer'
const PRODUCER_META = { agentType: 'producer', description: 'Build it' }

type Entry = object | string

function record(extra: object = {}): object {
	return {
		pid: LIVE_PID,
		sessionId: SESSION_ID,
		cwd: ROOT,
		startedAt: STARTED,
		status: 'busy',
		statusUpdatedAt: STARTED,
		name: NAME,
		...extra,
	}
}

function text_of(entry: Entry): string {
	return typeof entry === 'string' ? entry : JSON.stringify(entry)
}

// A Claude Code directory holding one session file for each entry, in their order.
function config_with(entries: ReadonlyArray<Entry>): string {
	const config = create_directory('board-sessions-')
	const sessions = path.join(config, 'sessions')

	mkdirSync(sessions)

	for (const [index, entry] of entries.entries()) {
		writeFileSync(path.join(sessions, `${String(index + 1)}.json`), text_of(entry))
	}

	return config
}

// An agent's transcript last written at `wrote_ms`, its launch record `meta` beside it where given.
function write_agent(config: string, id: string, wrote_ms: number, meta?: Entry): void {
	const project = path.join(config, 'projects', cost_transcript.project_slug(ROOT))
	const directory = cost_transcript.unit_directory(project, SESSION_ID)
	const transcript = path.join(directory, `agent-${id}.jsonl`)
	const wrote = new Date(wrote_ms)

	mkdirSync(directory, { recursive: true })
	writeFileSync(transcript, '')
	utimesSync(transcript, wrote, wrote)

	if (meta !== undefined) {
		writeFileSync(path.join(directory, `agent-${id}.meta.json`), text_of(meta))
	}
}

function read_in(config_directory: string): Array<AgentSession> {
	return run_board_sessions.read_at({
		config_directory,
		root: ROOT,
		now_ms: NOW,
		is_live: (pid) => pid !== DEAD_PID,
	})
}

function names(entries: ReadonlyArray<Entry>): Array<string> {
	return read_in(config_with(entries)).map((session) => session.name)
}

function agent_ids(config: string): Array<string> {
	return read_in(config).flatMap(({ agents }) => agents.map((agent) => agent.id))
}

describe('run_board_sessions.read_at sessions', () => {
	it('reads a working session with its name, its status and since when', () => {
		const config = config_with([record()])

		expect(read_in(config)).toStrictEqual([
			{ id: SESSION_ID, name: NAME, status: 'busy', status_ms: STARTED, agents: [] },
		])
	})

	it('names a session with no name, or a blank one, by the head of its id', () => {
		const unnamed = [record({ name: undefined }), record({ name: ' \n' })]

		expect(names(unnamed)).toStrictEqual([SHORT_NAME, SHORT_NAME])
	})

	it('draws a name with a line break on one line', () => {
		expect(names([record({ name: 'one\n\ttwo' })])).toStrictEqual(['one two'])
	})

	it('orders the sessions by when they started, not by their files', () => {
		const later = record({ name: 'later', startedAt: STARTED + 1 })

		expect(names([later, record({ name: 'first' })])).toStrictEqual(['first', 'later'])
	})

	it.each([
		['a dead process', record({ pid: DEAD_PID })],
		['another checkout', record({ cwd: '/work/other' })],
		['an idle session with no agent', record({ status: 'idle' })],
		['a session id that leaves the directory', record({ sessionId: '../other' })],
		['a record with no status', record({ status: undefined })],
		['a broken file', '{"pid": 101,'],
		['an empty file', ''],
	])('leaves out %s and keeps the rest', (_name, entry) => {
		expect(names([entry, record({ name: 'kept' })])).toStrictEqual(['kept'])
	})
})

describe('run_board_sessions.read_at session files', () => {
	it('reads none where the sessions directory is missing', () => {
		expect(read_in(create_directory('board-sessions-none-'))).toStrictEqual([])
	})

	it('reads no file that is not named by a process', () => {
		const config = config_with([])

		writeFileSync(path.join(config, 'sessions', 'note.json'), text_of(record()))
		expect(read_in(config)).toStrictEqual([])
	})
})

describe('run_board_sessions.read_at agents', () => {
	it('keeps an agent written exactly 15 minutes ago and drops one a second older', () => {
		const config = config_with([record()])

		write_agent(config, 'edge', NOW - LIVE_MS, PRODUCER_META)
		write_agent(config, 'past', NOW - LIVE_MS - MS_PER_SECOND, PRODUCER_META)
		expect(agent_ids(config)).toStrictEqual(['edge'])
	})

	it('drops a finished agent, and one whose record is missing, broken or without a type', () => {
		const config = config_with([record()])

		write_agent(config, 'done', NOW, { ...PRODUCER_META, finished: true })
		write_agent(config, 'bare', NOW)
		write_agent(config, 'broken', NOW, '{"agentType":')
		write_agent(config, 'untyped', NOW, { description: 'x' })
		write_agent(config, 'live', NOW, { ...PRODUCER_META, finished: false })
		expect(agent_ids(config)).toStrictEqual(['live'])
	})

	it.each([
		['runs', NOW, [NAME]],
		['went quiet', NOW - LIVE_MS - MS_PER_SECOND, []],
	])('draws an idle session by whether its agent %s', (_name, wrote_ms, drawn) => {
		const config = config_with([record({ status: 'idle' })])

		write_agent(config, 'a1', wrote_ms, PRODUCER_META)
		expect(read_in(config).map((session) => session.name)).toStrictEqual(drawn)
	})
})

describe('run_board_sessions.read_at agent rows', () => {
	it('reads what the agent is, what it was asked on one line, and when it last wrote', () => {
		const config = config_with([record()])
		const wrote_ms = NOW - MS_PER_MINUTE

		write_agent(config, 'a1', wrote_ms, { agentType: PLUGIN_TYPE, description: 'a\nb' })
		expect(read_in(config)[0]?.agents).toStrictEqual([
			{
				id: 'a1',
				type: PLUGIN_TYPE,
				description: 'a b',
				started_ms: expect.any(Number),
				wrote_ms,
			},
		])
	})

	it('orders the agents by when they started, then by id', () => {
		const config = config_with([record()])
		const ids = ['c', 'a', 'b']

		for (const id of ids) write_agent(config, id, NOW, PRODUCER_META)
		const agents = read_in(config)[0]?.agents ?? []
		const ordered = agents.toSorted(
			(left, right) => left.started_ms - right.started_ms || left.id.localeCompare(right.id),
		)

		expect(agents).toHaveLength(ids.length)
		expect(agents).toStrictEqual(ordered)
	})
})
