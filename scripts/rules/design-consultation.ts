import { existsSync } from 'node:fs'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { design_consultation as design_unit } from '#scripts/agent/design-consultation'
import { cost_blocks } from '#scripts/cost-runtime/cost-blocks'
import { json_value } from '#scripts/lib/json-value'
import { transcript_record, type TranscriptBlock } from '#scripts/lib/transcript-record'
import { time_background } from '#scripts/time-runtime/time-background'
import { time_reported_failure } from '#scripts/time-runtime/time-reported-failure'
import { time_transcript_line, type Block } from '#scripts/time-runtime/time-transcript-line'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { z } from 'zod'
import { decision_table } from './decision-table'
import { last_prompt } from './last-prompt'
import { main_model_reader } from './main-model'
import { stop_decision } from './stop-decision'
import { turn_filings } from './turn-filings'

// A design decision goes to the `design-consultant` unit on the design model (joshuafolkken/kit#9533).
//
// **Two signals, both mechanical.** The reply's own shape — a line starting `Auto-decided:`, which a
// design decision taken alone is logged with (an operational one carries the operational marker before
// the colon and does not fire), or a table cell that is the recommendation column (`DECISION_COLUMN`) exactly,
// which a design decision asked of a person is laid out in — or the person's prompt holding a request
// word (`JOSH_DESIGN_PROMPT_WORDS`, else `DEFAULT_PROMPT_WORDS`). A turn with either and no dispatch of
// the unit on `JOSH_DESIGN_MODEL` is refused at its stop. An operational ask (a Tier C approval, whether
// to start something) names its column `DECISION_COLUMN` with an operational suffix and does not fire. A decision written as
// free prose is not caught: an accepted limit.
//
// **The design model and the dispatch match are `scripts/agent/design-consultation.ts`'s** — the
// `issue:plan` / `run:park` check reads the same ones.
//
// **Quiet where there is no main line to hand it from**: a launched session, and a main line already on
// the design model. A delegated unit never reaches this rule — it ends on `SubagentStop`, not `Stop`.

const AUTO_DECIDED = 'Auto-decided:'
const { DECISION_COLUMN, TABLE_CELL, is_table_line } = decision_table
const PROMPT_WORDS_KEY = 'JOSH_DESIGN_PROMPT_WORDS'
// Words that ask for thinking. A word a mechanical request uses too ("organize this") stays out.
const DEFAULT_PROMPT_WORDS: ReadonlyArray<string> = [
	'考えて',
	'提案して',
	'どう思う',
	'設計:',
	'design:',
	'what do you think',
	'propose',
	'think about',
]
const LIST_SEPARATOR = ','
const FULL_WIDTH_COLON = /：/gu
const REGEX_SPECIAL = /[$()*+.?[\\\]^{|}]/gu
const DELEGATION = '.claude/skills/workflow-commands/delegation.md'
// What a notice-opened turn's opener names: a subagent hand-back's frame its agent, a task
// notification its call; a background launch result names the agent after `AGENT_ID_LABEL`.
const HAND_BACK_FROM = /<agent-message from="([^"]+)">/u
const NOTICE_CALL = /<tool-use-id>([^<]+)<\/tool-use-id>/u
const AGENT_ID_LABEL = 'agentId: '
const OPENER_SCHEMA = z.object({ message: z.object({ content: z.unknown() }) })
const QUEUED_SCHEMA = z.object({
	attachment: z.object({ type: z.literal('queued_command'), prompt: z.unknown() }),
})
const { DESIGN_MODEL_KEY, UNIT_TYPE, design_model, is_consultation, is_dispatchable, normalized } =
	design_unit
const ASSISTANT = 'assistant'

// The turn facts the reply's signal is read against.
interface TurnFacts {
	// A task notification or subagent hand-back opened the turn.
	is_notice_turn: boolean
	// The reply's `DECISION_COLUMN` table repeats an earlier turn's decisions — `is_decision_repeated`.
	is_decision_repeated: boolean
}

// Case and the full-width colon do not separate a prompt from a listed word.
function folded(text: string): string {
	return text.replaceAll(FULL_WIDTH_COLON, ':').toLowerCase()
}

// A listed word counts only whole: `propose` does not fire on "proposed".
function holds_word(text: string, word: string): boolean {
	const escaped = word.replaceAll(REGEX_SPECIAL, String.raw`\$&`)

	return new RegExp(`(?<![a-z])${escaped}(?![a-z])`, 'u').test(text)
}

// Read at delivery, not import: the hook loads `.env`, which may list the words.
function prompt_words(environment: NodeJS.ProcessEnv): ReadonlyArray<string> {
	const listed = (environment[PROMPT_WORDS_KEY] ?? '')
		.split(LIST_SEPARATOR)
		.map((word) => folded(word.trim()))
		.filter((word) => word.length > 0)

	return listed.length > 0 ? listed : DEFAULT_PROMPT_WORDS
}

function is_design_prompt(prompt: string | undefined, environment: NodeJS.ProcessEnv): boolean {
	const text = folded(prompt ?? '')

	return prompt_words(environment).some((word) => holds_word(text, word))
}

// A table row with a cell that is the recommendation column exactly: the operational column (the same
// name with a suffix) and the name inside a cell's prose do not count.
function is_decision_row(line: string): boolean {
	if (!is_table_line(line)) return false

	return line.split(TABLE_CELL).some((cell) => cell.trim() === DECISION_COLUMN)
}

// A line that starts with the log label: a quote of it mid-line and the operational label (the
// operational marker before the colon) do not count.
function is_auto_decided_line(line: string): boolean {
	return stop_decision.bare_line(line).startsWith(AUTO_DECIDED)
}

// Each decision row of the text's `DECISION_COLUMN` tables, keyed on its label and that column's cell:
// the other cells (the current state) change between turns without making a new decision.
function decision_rows(text: string): Array<string> {
	return decision_table
		.tables_of(text)
		.flatMap((table) => decision_table.column_pairs(table, DECISION_COLUMN))
		.map((pair) => JSON.stringify(pair))
}

function assistant_text(line: string): Array<string> {
	const record = transcript_record.parse(line)
	if (record?.type !== ASSISTANT) return []

	return transcript_record.blocks_of(record).map((block) => block.text ?? '')
}

// A prompt line that opens a turn. A Stop-hook send-back is written as a prompt line but continues the
// turn it sent back, so a dispatch before it still answers for the rewritten reply (#9747).
function is_turn_start(line: string): boolean {
	if (!turn_filings.is_prompt_line(line)) return false

	return time_transcript_line.parse_line(line)?.stop_feedback === ''
}

// The tail from the line that opened this turn on; the whole tail when none is on it.
function current_turn(tail: string): string {
	const lines = tail.split('\n')
	const start = lines.findLastIndex((line) => is_turn_start(line))

	return lines.slice(Math.max(start, 0)).join('\n')
}

function is_send_back(line: string): boolean {
	const feedback = time_transcript_line.parse_line(line)?.stop_feedback

	return feedback !== undefined && feedback !== ''
}

// The lines outside a Stop-hook send-back's rewrite: from a send-back prompt line to the next prompt
// line. A rewrite stops with `stop_hook_active`, so a table it carried was never design-checked.
function checked_lines(lines: ReadonlyArray<string>): ReadonlyArray<string> {
	let is_rewrite = false

	return lines.filter((line) => {
		if (turn_filings.is_prompt_line(line)) is_rewrite = is_send_back(line)

		return !is_rewrite
	})
}

// What the session wrote before this turn opened: a table refused and re-sent in this turn does not
// show itself, a Stop-hook send-back included (`current_turn`), and neither does one an earlier turn
// wrote only in a send-back rewrite (`checked_lines`).
function prior_assistant_text(tail: string): string {
	const turn = current_turn(tail)
	const prior = tail.slice(0, tail.length - turn.length)

	return checked_lines(prior.split('\n'))
		.flatMap((line) => assistant_text(line))
		.join('\n')
}

// The reply's `DECISION_COLUMN` table repeats decisions an earlier turn laid out: every row it has, its
// label with the same `DECISION_COLUMN` cell, is in such a table the session wrote before this turn. A
// repeated table is no new decision; a changed recommendation under an old label is one.
function is_decision_repeated(message: string, tail: string): boolean {
	const rows = decision_rows(message)
	if (rows.length === 0) return false
	const shown = new Set(decision_rows(prior_assistant_text(tail)))

	return rows.every((row) => shown.has(row))
}

// The reply lays out a `DECISION_COLUMN` table no earlier turn showed.
function has_new_table(message: string, is_repeated: boolean): boolean {
	return !is_repeated && message.split('\n').some((line) => is_decision_row(line))
}

function is_decision_reply(message: string, is_repeated: boolean): boolean {
	if (message.split('\n').some((line) => is_auto_decided_line(line))) return true

	return has_new_table(message, is_repeated)
}

// The reply or the prompt carries a design decision. A notice-opened turn's prompt is an earlier
// turn's, whose own stop already answered for it.
function has_signal(
	message: string,
	prompt: string | undefined,
	turn: TurnFacts,
	environment: NodeJS.ProcessEnv = process.env,
): boolean {
	if (is_decision_reply(message, turn.is_decision_repeated)) return true
	if (turn.is_notice_turn) return false

	return is_design_prompt(prompt, environment)
}

function blocks_of(text: string): ReadonlyArray<Block> {
	return text.split('\n').flatMap((line) => time_transcript_line.parse_line(line)?.blocks ?? [])
}

function is_design_dispatch(block: Block, design: string): boolean {
	if (block.type !== cost_blocks.TOOL_USE_TYPE) return false

	return is_consultation({ name: block.name, input: block.input }, design)
}

// The text of the line that opened this turn — `person_turn` starts at it.
function opener_text(turn: string): string {
	const opener = turn.split('\n', 1)[0] ?? ''
	const parsed = OPENER_SCHEMA.safeParse(json_value.parse_or_undefined(opener))

	return parsed.success ? time_reported_failure.result_text(parsed.data.message.content) : ''
}

// The call a background launch result names the agent in.
function launch_call(reach: string, agent: string): string | undefined {
	const line = reach.split('\n').find((text) => text.includes(`${AGENT_ID_LABEL}${agent}`))

	return time_transcript_line.parse_line(line ?? '')?.blocks.find((block) => block.result_id !== '')
		?.result_id
}

// The text of each notice queued into this turn after its opener — the harness records one delivered
// mid-turn as an `attachment` line (`queued_command`), not a `user` line.
function queued_texts(turn: string): ReadonlyArray<string> {
	return turn
		.split('\n')
		.map((line) => QUEUED_SCHEMA.safeParse(json_value.parse_or_undefined(line)).data)
		.filter((queued) => queued !== undefined)
		.map((queued) => time_reported_failure.result_text(queued.attachment.prompt))
}

// The call whose report a relayed message carries: a task notification names the call, a hand-back
// its agent.
function relayed_call(relay: string, reach: string): string | undefined {
	const call = NOTICE_CALL.exec(relay)?.[1]
	if (call !== undefined) return call
	const agent = HAND_BACK_FROM.exec(relay)?.[1]

	return agent === undefined ? undefined : launch_call(reach, agent)
}

// The message relays a report: a task notification or a subagent's hand-back.
function is_relay(message: string): boolean {
	return NOTICE_CALL.test(message) || HAND_BACK_FROM.test(message)
}

// The reports that reached this turn: the one that opened it and each queued into it.
function relays_of(turn: string): ReadonlyArray<string> {
	return [opener_text(turn), ...queued_texts(turn)].filter((message) => is_relay(message))
}

function is_relayed_dispatch(text: string, relays: ReadonlyArray<string>, design: string): boolean {
	const calls = new Set(relays.map((relay) => relayed_call(relay, text)))

	return blocks_of(text).some((block) => calls.has(block.id) && is_design_dispatch(block, design))
}

// The transcript as far back as the person's prompt is read (`last_prompt`), '' with none to read.
function prompt_reach(transcript_path: string): string {
	if (transcript_path === '' || !existsSync(transcript_path)) return ''

	return transcript_tail.read_tail(transcript_path, last_prompt.prompt_reach_bytes)
}

// A design dispatch's report reached this turn — opening it or queued into it (`is_dispatched`).
function is_reported(turn: string, tail: string, design: string, transcript_path: string): boolean {
	const relays = relays_of(turn)
	if (relays.length === 0) return false

	return (
		is_relayed_dispatch(tail, relays, design) ||
		is_relayed_dispatch(prompt_reach(transcript_path), relays, design)
	)
}

// A dispatch counts for the turn it is made in, and for the turn its own report reaches — opening it
// or queued into it, found anywhere in the tail, since the report may arrive after a later prompt from
// the person, and past it within the prompt reach when the transcript grew while the unit ran (#9747)
// — never for a later turn only other reports reach (a new decision there owes its own dispatch). A
// skill body, a Stop-hook send-back or another harness line inside the turn does not open a new one
// (`last_prompt.person_turn`).
function is_dispatched(tail: string, design: string, transcript_path: string): boolean {
	const turn = last_prompt.person_turn(tail)
	if (blocks_of(turn).some((block) => is_design_dispatch(block, design))) return true

	return is_reported(turn, tail, design, transcript_path)
}

// A result that is the unit's report: neither a background launch's receipt (matched anchored, so a
// report quoting the receipt still counts) nor a refused call's error.
function is_answer(block: TranscriptBlock): boolean {
	if (block.is_error === true) return false
	const text = time_reported_failure.result_text(block.content)

	return time_background.agent_launch_id(text) === ''
}

// The calls whose result on the line is the unit's answer (`is_answer`).
function answered_calls(line: string): ReadonlyArray<string> {
	const record = transcript_record.parse(line)
	if (record === undefined) return []

	return transcript_record
		.blocks_of(record)
		.filter((block) => is_answer(block))
		.map((block) => block.tool_use_id ?? '')
		.filter((id) => id !== '')
}

// The unit has answered this turn: a dispatch whose result is its report (a foreground call), or a
// background dispatch whose report reached the turn. A background launch alone has not answered, so a
// `DECISION_COLUMN` table waits for it (joshuafolkken/kit#10014).
function is_returned(tail: string, design: string, transcript_path: string): boolean {
	const turn = last_prompt.person_turn(tail)
	const answered = new Set(turn.split('\n').flatMap((line) => answered_calls(line)))
	const dispatches = blocks_of(turn).filter((block) => is_design_dispatch(block, design))
	if (dispatches.some((block) => answered.has(block.id))) return true

	return is_reported(turn, tail, design, transcript_path)
}

// No `Agent` call can name the design model, or the main line is on it already, or is not a Claude
// model at all (a Codex session's) and so carries no `Agent` tool.
function needs_no_dispatch(tail: string, design: string): boolean {
	if (!is_dispatchable(design)) return true
	const model = main_model_reader.main_model(tail, undefined)
	if (model === undefined) return false
	const main = normalized(model)

	return main === design || !is_dispatchable(main)
}

// A launched session, or no dispatch possible or needed.
function owes_no_hand_off(tail: string, environment: NodeJS.ProcessEnv): boolean {
	if (agent_session_role.is_launched(environment)) return true

	return needs_no_dispatch(tail, design_model(environment))
}

// The turn owes no hand-off: a launched session, no dispatch possible or needed, or the unit
// dispatched on the design model this turn. `transcript_path` ('' for none) widens the search for a
// relayed call past the tail.
function is_consulted(
	tail: string,
	environment: NodeJS.ProcessEnv = process.env,
	transcript_path = '',
): boolean {
	if (owes_no_hand_off(tail, environment)) return true

	return is_dispatched(tail, design_model(environment), transcript_path)
}

// The turn owes no hand-off, or the unit dispatched this turn has answered it (`is_returned`).
function is_answered(
	tail: string,
	environment: NodeJS.ProcessEnv = process.env,
	transcript_path = '',
): boolean {
	if (owes_no_hand_off(tail, environment)) return true

	return is_returned(tail, design_model(environment), transcript_path)
}

// Read at delivery, not import: the hook loads `.env`, which may name the design model.
function reason(environment: NodeJS.ProcessEnv = process.env): string {
	const model = design_model(environment)

	return (
		`⛔ design consultation: this turn decides a design (a line starting \`Auto-decided:\`, a \`推奨と理由\` column ` +
		`or a \`${PROMPT_WORDS_KEY}\` request word in the prompt) without the \`${UNIT_TYPE}\`. Dispatch it ` +
		`with \`model: "${model}"\` (\`${DESIGN_MODEL_KEY}\`) and \`run_in_background: false\`, then write the ` +
		`decision from its recommendation (\`${DELEGATION}\` → "A design decision goes to the design model"). ` +
		`Hold a \`${DECISION_COLUMN}\` table until the unit has returned: a background launch whose report has not arrived does not count. ` +
		`An operational choice (park release, retry, ordering) is logged as \`Auto-decided（運用）:\` instead; ` +
		`an operational-only table names its column \`${DECISION_COLUMN}（運用）\`.`
	)
}

const PROMPT_SCHEMA = z.object({ prompt: z.string() })

// A design prompt in a session that can dispatch the unit on the design model.
function is_hinted(prompt: string, design: string, environment: NodeJS.ProcessEnv): boolean {
	if (agent_session_role.is_launched(environment) || !is_dispatchable(design)) return false

	return is_design_prompt(prompt, environment)
}

// The `UserPromptSubmit` line a design-request prompt gets, `''` otherwise — the hand-off named before
// the turn starts, so the stop has nothing to refuse.
function prompt_hint(raw_payload: string, environment: NodeJS.ProcessEnv = process.env): string {
	const parsed = PROMPT_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))

	const design = design_model(environment)
	if (!parsed.success || !is_hinted(parsed.data.prompt, design, environment)) return ''

	return `Design request: dispatch the \`${UNIT_TYPE}\` agent with \`model: "${design}"\` and \`run_in_background: false\`, then decide from its recommendation (\`${DELEGATION}\`).`
}

const design_stop = {
	assistant_text,
	has_new_table,
	has_signal,
	is_answered,
	is_consulted,
	is_decision_repeated,
	prompt_hint,
	reason,
}

export type { TurnFacts }
export { design_stop }
