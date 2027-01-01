import { readdirSync, statSync, type Stats } from 'node:fs'
import path from 'node:path'
import { agent_unit_meta } from '#scripts/agent/agent-unit-meta'
import { cost_transcript } from '#scripts/cost-runtime/cost-transcript'
import { process_identity } from '#scripts/josh/process-identity'
import { json_value } from '#scripts/lib/json-value'
import { file_reader } from '#scripts/lib/read-file'
import { MS_PER_MINUTE } from '#scripts/lib/timeouts'
import { usage_state_path } from '#scripts/usage/usage-state-path'
import { z } from 'zod'

// The Claude sessions working in this repository and the subagents each one runs, which the 🤖 agents
// section draws (`render/run-board-render-agents.ts`): work with no Issue has no row anywhere else.
//
// A session is Claude Code's own record of it, `<config>/sessions/<pid>.json`; an agent is the record
// beside its transcript (`agent-unit-meta.ts`) and that transcript's two file times. No transcript is
// opened. Both formats are the harness's own, so a record that is missing, unreadable or of another
// shape leaves its row out and never fails the board's read.

const SESSION_FILE = /^\d+\.json$/u
const UNIT_FILE = /^agent-([\w-]+)\.jsonl$/u
const CONTROL = /\p{Cc}+/gu
const IDLE = 'idle'
const ID_SHOWN = 8
// How long after its transcript last moved an agent still counts as running: one cut off with its
// session never records that it finished.
const LIVE_MINUTES = 15
const LIVE_MS = LIVE_MINUTES * MS_PER_MINUTE

const SESSION_SCHEMA = z.object({
	pid: z.number(),
	// A directory's name too, so nothing that could leave it.
	sessionId: z.string().regex(/^[\w-]+$/u),
	cwd: z.string(),
	startedAt: z.number(),
	status: z.string().min(1),
	statusUpdatedAt: z.number(),
	name: z.string().optional(),
})

type SessionRecord = z.infer<typeof SESSION_SCHEMA>

// A running subagent: when its transcript was made and when it was last written.
interface SessionAgent {
	id: string
	type: string
	description: string
	started_ms: number
	wrote_ms: number
}

// A session with its running subagents, its status as recorded and since when.
interface AgentSession {
	id: string
	name: string
	status: string
	status_ms: number
	agents: ReadonlyArray<SessionAgent>
}

// Where the records are, the checkout whose sessions are read, the moment and the liveness probe.
interface SessionsAt {
	config_directory: string
	root: string
	now_ms: number
	is_live: (pid: number) => boolean
}

// The text on one line, as a row must be.
function one_line(text: string): string {
	return text.replaceAll(CONTROL, ' ').trim()
}

function names_in(directory: string): Array<string> {
	try {
		return readdirSync(directory)
	} catch {
		return []
	}
}

function stats_of(file: string): Stats | undefined {
	try {
		return statSync(file)
	} catch {
		return undefined
	}
}

function agent_of(directory: string, id: string, times: Stats): Array<SessionAgent> {
	const meta = agent_unit_meta.read(directory, id)

	if (meta?.agentType === undefined || meta.finished === true) return []

	return [
		{
			id,
			type: one_line(meta.agentType),
			description: one_line(meta.description ?? ''),
			started_ms: times.birthtimeMs,
			wrote_ms: times.mtimeMs,
		},
	]
}

// The agent a file in `directory` is the transcript of, while it runs; the file's time is asked before
// its record is read, since a long session leaves many finished ones.
function running_agent(directory: string, name: string, now_ms: number): Array<SessionAgent> {
	const id = UNIT_FILE.exec(name)?.[1]
	if (id === undefined) return []
	const times = stats_of(path.join(directory, name))

	if (times === undefined || now_ms - times.mtimeMs > LIVE_MS) return []

	return agent_of(directory, id, times)
}

function agents_of(session_id: string, at: SessionsAt): Array<SessionAgent> {
	const project = cost_transcript.project_slug(at.root)
	const transcripts = path.join(at.config_directory, 'projects', project)
	const directory = cost_transcript.unit_directory(transcripts, session_id)

	return names_in(directory)
		.flatMap((name) => running_agent(directory, name, at.now_ms))
		.toSorted((left, right) => left.started_ms - right.started_ms || (left.id < right.id ? -1 : 1))
}

function record_of(file: string, at: SessionsAt): Array<SessionRecord> {
	const text = file_reader.read_if_readable(file) ?? ''
	const { data } = SESSION_SCHEMA.safeParse(json_value.parse_or_undefined(text))

	return data?.cwd === at.root && at.is_live(data.pid) ? [data] : []
}

function name_of(record: SessionRecord): string {
	const name = one_line(record.name ?? '')

	return name === '' ? `session ${record.sessionId.slice(0, ID_SHOWN)}` : name
}

function session_of(record: SessionRecord, at: SessionsAt): AgentSession {
	return {
		id: record.sessionId,
		name: name_of(record),
		status: one_line(record.status),
		status_ms: record.statusUpdatedAt,
		agents: agents_of(record.sessionId, at),
	}
}

// The live sessions of `root`'s checkout that are at work — not idle, or idle with an agent running —
// the one started first first.
function read_at(at: SessionsAt): Array<AgentSession> {
	const directory = path.join(at.config_directory, 'sessions')

	return names_in(directory)
		.filter((name) => SESSION_FILE.test(name))
		.flatMap((name) => record_of(path.join(directory, name), at))
		.toSorted((left, right) => left.startedAt - right.startedAt)
		.map((record) => session_of(record, at))
		.filter((session) => session.status !== IDLE || session.agents.length > 0)
}

// Claude Code's own directory, which kit's state directory stands in (`usage-state-path.ts`).
function config_directory(): string {
	return path.dirname(path.dirname(usage_state_path.board()))
}

// The sessions of this repository: a board in a linked worktree reads its main checkout's.
function read(): Array<AgentSession> {
	return read_at({
		config_directory: config_directory(),
		root: cost_transcript.session_cwd(process.cwd()),
		now_ms: Date.now(),
		is_live: process_identity.is_present_pid,
	})
}

const run_board_sessions = { read, read_at }

export { run_board_sessions }
export type { AgentSession, SessionAgent, SessionsAt }
