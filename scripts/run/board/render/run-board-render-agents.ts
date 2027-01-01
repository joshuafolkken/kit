import { run_board_fit, type DetailPart } from '#scripts/run/board/run-board-fit'
import { run_board_label_pair } from '#scripts/run/board/run-board-label-pair'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import { run_board_length } from '#scripts/run/board/run-board-length'
import type { AgentSession, SessionAgent } from '#scripts/run/board/run-board-sessions'
import { run_board_render_section } from './run-board-render-section'
import { run_board_render_title } from './run-board-render-title'

// The 🤖 agents section: each Claude session at work that was opened in this repository's main checkout
// (`run-board-sessions.ts`), its running subagents under it. A session's line says its name, its status
// and since when; an agent's its kind, how long it has run, 💤 how long since it last wrote, its type
// and what it was asked. The agents' lines are details, so a short pane drops them first and the session
// says how many it has (`run-board-fit-cut.ts`).

const { PHASE_ICONS, STATE_ICONS } = run_board_labels
const { ROW_INDENT, counted, heading_lines } = run_board_render_section
const { width_of } = run_board_fit
const LABEL = run_board_label_pair.pair('🤖', 'agents')
const SESSION_ICON = '▶'
const AGENT_ICON = '🤖'
const DETAIL_INDENT = `${ROW_INDENT}${ROW_INDENT}`
const GAP = '  '
// The columns a session's name takes where the pane has room for them.
const NAME_WIDTH = 50
// A long-quiet agent is not listed (`run-board-sessions.ts`), so its quiet time never draws hours.
const QUIET_WIDTH = 5
const ELAPSED_WIDTH = 6
// A length drawn in one unit under the hour: `16″`, `32′`, then `1°12′`.
const UNIT_SPAN = 3
const PLUGIN_PREFIX = /^kit:/u
const ICONS: ReadonlyMap<string, string> = new Map([
	['producer', PHASE_ICONS.implement],
	['reviewer', PHASE_ICONS.review],
	['reviewer-verification', PHASE_ICONS.review],
	['investigator', PHASE_ICONS.investigate],
	['design-consultant', PHASE_ICONS.investigate],
	['Explore', PHASE_ICONS.investigate],
	['Plan', PHASE_ICONS.plan],
])

// What the section is drawn from: the sessions, the moment, and the pane's columns where one is read.
interface AgentsView {
	sessions?: ReadonlyArray<AgentSession> | undefined
	now_ms: number
	columns?: number | undefined
}

// A view with its columns as wide as the widest text in each, counted in terminal columns: a name is
// often Japanese, two columns a character.
interface Columns {
	now_ms: number
	pane: number
	status: number
	type: number
}

function ago(from_ms: number, now_ms: number, width: number): string {
	return run_board_length.fitted_span_of(now_ms - from_ms, UNIT_SPAN, 'down').padStart(width)
}

function padded(text: string, width: number): string {
	return `${text}${' '.repeat(Math.max(0, width - width_of(text)))}`
}

// The text within `columns`, ending on an ellipsis where it is cut.
function within(text: string, columns: number): string {
	return width_of(text) <= columns ? text : run_board_render_title.columns_cut(text, columns)
}

function icon_of(type: string): string {
	return ICONS.get(type.replace(PLUGIN_PREFIX, '')) ?? AGENT_ICON
}

function agent_text(agent: SessionAgent, at: Columns): string {
	const elapsed = ago(agent.started_ms, at.now_ms, ELAPSED_WIDTH)
	const quiet = ago(agent.wrote_ms, at.now_ms, QUIET_WIDTH)
	const head = `${DETAIL_INDENT}${icon_of(agent.type)} ${elapsed} ${STATE_ICONS.parked} ${quiet}`

	return within(`${head}${GAP}${padded(agent.type, at.type)}${GAP}${agent.description}`, at.pane)
}

// The session's line, its name giving up the columns a narrow pane has no room for, and `count` of its
// agents after it once their own lines are cut.
function session_text(session: AgentSession, at: Columns, count = ''): string {
	const lead = `${ROW_INDENT}${SESSION_ICON} `
	const since = ago(session.status_ms, at.now_ms, ELAPSED_WIDTH)
	const tail = `${GAP}${padded(session.status, at.status)} ${since}`
	const counts = `${GAP}×${String(session.agents.length)}`
	const room = at.pane - width_of(`${lead}${tail}${counts}`)
	const width = Math.max(1, Math.min(NAME_WIDTH, room))

	return within(`${lead}${padded(within(session.name, width), width)}${tail}${count}`, at.pane)
}

function session_lines(session: AgentSession, at: Columns): DetailPart['lines'] {
	const count = session.agents.length
	const text = session_text(session, at)
	const cut = count === 0 ? text : session_text(session, at, `${GAP}×${String(count)}`)

	return [
		{ text, cut, is_detail: false },
		...session.agents.map((agent) => ({ text: agent_text(agent, at), is_detail: true })),
	]
}

function widest(texts: ReadonlyArray<string>): number {
	return Math.max(0, ...texts.map((text) => width_of(text)))
}

// `undefined` with no session at work: no heading is drawn.
function agents_part(view: AgentsView): DetailPart | undefined {
	const { sessions = [], now_ms, columns = Infinity } = view
	if (sessions.length === 0) return undefined
	const at: Columns = {
		now_ms,
		pane: columns,
		status: widest(sessions.map((session) => session.status)),
		type: widest(sessions.flatMap((session) => session.agents.map((agent) => agent.type))),
	}

	return {
		head: heading_lines(counted(LABEL, sessions.length)),
		label: LABEL,
		summary: String(sessions.length),
		lines: sessions.flatMap((session) => session_lines(session, at)),
	}
}

const run_board_render_agents = { agents_part }

export { run_board_render_agents }
export type { AgentsView }
