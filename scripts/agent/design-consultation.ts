import { own_transcript } from '#scripts/cost-runtime/own-transcript'
import { json_value } from '#scripts/lib/json-value'
import { transcript_record } from '#scripts/lib/transcript-record'
import { agent_consultation_model } from './agent-consultation-model'

// **A launched session's judgment points go to the `design-consultant` unit** (joshuafolkken/kit#9546):
// a plan that weighs approaches (its `PLAN_HEADING` section) and a `needs-decision` park are
// trade-offs, which the scheduler or lane model otherwise decides alone — joshuafolkken/kit#9530's lane
// recommendation was overturned by a later consultation. `issue:plan` and `run:park` refuse such a body
// until this session has dispatched the unit, and the body carries its conclusion as one
// `CONCLUSION_PREFIX` line.
//
// **Only a call on the design model counts**: `JOSH_DESIGN_MODEL`, else the unit's definition model
// (`fable`). A call naming no `model` runs on the definition's. **A run outside a Claude session** (a
// person at a shell) has no transcript to read, so it is not checked.
//
// **The count is kept on the body**: a checked body ends with a `josh:design-consultation` marker naming
// the signal and the session's consultation calls, so the retrospective counts them per signal
// (joshuafolkken/kit#9529). The count is the session's total so far, not a delta: a session that
// writes two marked bodies is read by its last marker, never their sum.

type ConsultationSignal = 'plan' | 'park'

interface ConsultationSession {
	cwd: string
	environment: NodeJS.ProcessEnv
}

interface SubagentCall {
	name: string
	input?: unknown
}

const DESIGN_MODEL_KEY = 'JOSH_DESIGN_MODEL'
const UNIT_TYPE = 'design-consultant'
const SUBAGENT_TOOLS: ReadonlySet<string> = new Set(['Agent', 'Task'])
const PLAN_HEADING = '### 方式の選択'
// Any heading level, and a heading with more text after it: a miss lets the plan through.
const PLAN_HEADING_PATTERN = /^#+\s*方式の選択/u
// The models an `Agent` call can name: its aliases and a Claude id. Any other `JOSH_DESIGN_MODEL` no call
// in a Claude transcript can match, so the check would refuse every body for good.
const AGENT_ALIASES: ReadonlySet<string> = new Set(['fable', 'opus', 'sonnet', 'haiku'])
const CLAUDE_ID_PREFIX = 'claude-'
const CONCLUSION_PREFIX = '相談:'
const MARKER = 'josh:design-consultation'
const { CONSULTATION_ALIAS } = agent_consultation_model

const SIGNAL_SUBJECT: Readonly<Record<ConsultationSignal, string>> = {
	plan: `\`issue:plan\` refused: the plan has a \`${PLAN_HEADING}\` section`,
	park: '`run:park` refused: a `needs-decision` park weighs options for a person',
}

function current_session(): ConsultationSession {
	return { cwd: process.cwd(), environment: process.env }
}

// A Claude id is its family's `Agent` alias (`claude-fable-5-2` → `fable`, `claude-opus-5-5` → `opus`), so
// an id and the alias match; any other model is itself.
function normalized(model: string): string {
	if (!model.startsWith(CLAUDE_ID_PREFIX)) return model
	const family = model.slice(CLAUDE_ID_PREFIX.length).split('-', 1)[0] ?? ''

	return AGENT_ALIASES.has(family) ? family : model
}

function design_model(environment: NodeJS.ProcessEnv): string {
	const model = environment[DESIGN_MODEL_KEY]?.trim() ?? ''

	return normalized(model.length > 0 ? model : CONSULTATION_ALIAS)
}

function is_unit(type: unknown): boolean {
	return typeof type === 'string' && (type === UNIT_TYPE || type.endsWith(`:${UNIT_TYPE}`))
}

function call_model(input: Record<string, unknown>): string {
	const { model } = input

	return normalized(typeof model === 'string' && model.length > 0 ? model : CONSULTATION_ALIAS)
}

function is_consultation(call: SubagentCall, model: string): boolean {
	const { input } = call

	if (!SUBAGENT_TOOLS.has(call.name) || !json_value.is_record(input)) return false

	return is_unit(input['subagent_type']) && call_model(input) === model
}

function calls_in(text: string, environment: NodeJS.ProcessEnv): number {
	const model = design_model(environment)
	const records = text.split('\n').map((line) => transcript_record.parse(line))

	return records
		.flatMap((record) => (record === undefined ? [] : transcript_record.tool_calls_of(record)))
		.filter((call) => is_consultation(call, model)).length
}

function is_dispatchable(model: string): boolean {
	return AGENT_ALIASES.has(model) || model.startsWith(CLAUDE_ID_PREFIX)
}

// `undefined` (not checked) outside a Claude session, or on a design model no `Agent` call can name.
function calls_of(session: ConsultationSession): number | undefined {
	if (!is_dispatchable(design_model(session.environment))) return undefined
	const text = own_transcript.read(session.cwd, session.environment)

	return text === undefined ? undefined : calls_in(text, session.environment)
}

function lines_of(body: string): ReadonlyArray<string> {
	return body.split('\n').map((line) => line.trim())
}

function has_signal(signal: ConsultationSignal, body: string): boolean {
	return signal === 'park' || lines_of(body).some((line) => PLAN_HEADING_PATTERN.test(line))
}

function has_conclusion(body: string): boolean {
	return lines_of(body).some((line) => line.startsWith(CONCLUSION_PREFIX))
}

function not_consulted(signal: ConsultationSignal, environment: NodeJS.ProcessEnv): string {
	return (
		`⛔ ${SIGNAL_SUBJECT[signal]} and this session has not consulted the \`${UNIT_TYPE}\` unit on ` +
		`\`${design_model(environment)}\` (\`${DESIGN_MODEL_KEY}\`). Dispatch \`Agent\` with ` +
		`\`subagent_type: ${UNIT_TYPE}\` on the choice, write its conclusion and reason as one ` +
		`\`${CONCLUSION_PREFIX} …\` line in the body, then rerun ` +
		'(`.claude/skills/workflow-commands/delegation.md`).'
	)
}

function unwritten(signal: ConsultationSignal): string {
	return `⛔ ${SIGNAL_SUBJECT[signal]} and the body has no \`${CONCLUSION_PREFIX} …\` line: write the \`${UNIT_TYPE}\` unit's conclusion and reason on one line, then rerun.`
}

function signal_refusal(
	signal: ConsultationSignal,
	body: string,
	session: ConsultationSession,
): string | undefined {
	const calls = calls_of(session)

	if (calls === undefined) return undefined
	if (calls === 0) return not_consulted(signal, session.environment)

	return has_conclusion(body) ? undefined : unwritten(signal)
}

// The refusal for a body that carries the signal without a consultation, or without its conclusion.
function refusal_of(
	signal: ConsultationSignal,
	body: string,
	session: ConsultationSession = current_session(),
): string | undefined {
	return has_signal(signal, body) ? signal_refusal(signal, body, session) : undefined
}

// The body with its count marker appended, when it carries the signal in a readable session.
function marked(
	signal: ConsultationSignal,
	body: string,
	session: ConsultationSession = current_session(),
): string {
	if (!has_signal(signal, body)) return body
	const calls = calls_of(session)

	return calls === undefined
		? body
		: `${body}\n\n<!-- ${MARKER} ${signal} calls=${String(calls)} -->`
}

// `design_model`, `normalized` and `is_consultation` are also the design-consultation Stop row's
// (`scripts/rules/design-consultation.ts`, joshuafolkken/kit#9533).
const design_consultation = {
	CONCLUSION_PREFIX,
	DESIGN_MODEL_KEY,
	PLAN_HEADING,
	UNIT_TYPE,
	design_model,
	is_consultation,
	is_dispatchable,
	is_unit,
	marked,
	normalized,
	refusal_of,
}

export type { ConsultationSession, ConsultationSignal, SubagentCall }
export { design_consultation }
