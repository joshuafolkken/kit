import { run_board_fit, type DetailPart } from '#scripts/run/board/run-board-fit'
import { run_board_label_pair } from '#scripts/run/board/run-board-label-pair'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import { run_board_length } from '#scripts/run/board/run-board-length'
import type { AgentSession, SessionAgent } from '#scripts/run/board/run-board-sessions'
import { run_board_render_lead } from './run-board-render-lead'
import { run_board_render_section } from './run-board-render-section'
import { run_board_render_title } from './run-board-render-title'

// The 🤖 agents section: each Claude session at work that was opened in this repository's main checkout
// (`run-board-sessions.ts`), its running subagents under it. A session's line says its status as an
// icon — the spinner while busy — how long it has had it, and its name; an agent's its kind, how long it
// has run, 💤 how long since it last wrote, its type and what it was asked. The times are drawn as a
// lane row's (`run-board-render-lead.ts`). The agents' lines are details, so a short pane drops them
// first and the session says how many it has (`run-board-fit-cut.ts`).

const { PHASE_ICONS, STATE_ICONS } = run_board_labels
const { TIME_WIDTH } = run_board_render_lead
const { ROW_INDENT, counted, heading_lines } = run_board_render_section
const { width_of } = run_board_fit
const LABEL = run_board_label_pair.pair('🤖', 'agents')
const BUSY = 'busy'
const IDLE = 'idle'
const AGENT_ICON = '🤖'
const DETAIL_INDENT = `${ROW_INDENT}${ROW_INDENT}`
const GAP = '  '
// A long-quiet agent is not listed (`run-board-sessions.ts`), so its quiet time never passes `14′59″`.
const QUIET_WIDTH = 6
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

// What the section is drawn from: the sessions, the moment, the pane's columns where one is read, and
// the spinner a live board turns; a still frame has none.
interface AgentsView {
	sessions?: ReadonlyArray<AgentSession> | undefined
	now_ms: number
	columns?: number | undefined
	spinner?: string | undefined
}

// A view with its type column as wide as the widest type, counted in terminal columns.
interface Columns {
	now_ms: number
	pane: number
	spinner: string | undefined
	type: number
}

function ago(from_ms: number, now_ms: number, width: number): string {
	return run_board_length.fitted_span_of(now_ms - from_ms, width, 'down').padStart(width)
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
	const elapsed = ago(agent.started_ms, at.now_ms, TIME_WIDTH)
	const quiet = ago(agent.wrote_ms, at.now_ms, QUIET_WIDTH)
	const head = `${DETAIL_INDENT}${icon_of(agent.type)} ${elapsed} ${STATE_ICONS.parked} ${quiet}`

	return within(`${head}${GAP}${padded(agent.type, at.type)}${GAP}${agent.description}`, at.pane)
}

// A session's status in two columns, the spinner with a blank after it.
function status_icon(status: string, spinner: string | undefined): string {
	if (status === IDLE) return STATE_ICONS.waiting
	if (status !== BUSY) return STATE_ICONS.unknown

	return spinner === undefined ? STATE_ICONS.running : `${spinner} `
}

// The session's name, after its status's own word where no icon says it.
function named(session: AgentSession): string {
	const { name, status } = session

	return status === BUSY || status === IDLE ? name : `${status}${GAP}${name}`
}

// The session's line, its name giving up the columns a narrow pane has no room for, and `count` of its
// agents after it once their own lines are cut.
function session_text(session: AgentSession, at: Columns, count = ''): string {
	const since = ago(session.status_ms, at.now_ms, TIME_WIDTH)
	const lead = `${ROW_INDENT}${status_icon(session.status, at.spinner)} ${since}${GAP}`
	const room = Math.max(1, at.pane - width_of(`${lead}${count}`))

	return within(`${lead}${within(named(session), room)}${count}`, at.pane)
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
	const { sessions = [], now_ms, columns = Infinity, spinner } = view
	if (sessions.length === 0) return undefined
	const at: Columns = {
		now_ms,
		pane: columns,
		spinner,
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
