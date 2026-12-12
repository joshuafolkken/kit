import { agent_session_role } from '#scripts/agent/agent-session-role'
import { design_consultation as design_unit } from '#scripts/agent/design-consultation'
import { cost_blocks } from '#scripts/cost-runtime/cost-blocks'
import { json_value } from '#scripts/lib/json-value'
import { time_transcript_line, type Block } from '#scripts/time-runtime/time-transcript-line'
import { z } from 'zod'
import { last_prompt } from './last-prompt'
import { main_model_reader } from './main-model'

// A design decision goes to the `design-consultant` unit on the design model (joshuafolkken/kit#9533).
//
// **Two signals, both mechanical.** The reply's own shape — the `Auto-decided:` line a decision taken
// alone is logged with, or a table row naming the recommendation column (`DECISION_COLUMN`) a decision
// asked of a person is laid out in — or the person's prompt holding a request word
// (`JOSH_DESIGN_PROMPT_WORDS`, else `DEFAULT_PROMPT_WORDS`). A turn with either and no dispatch of the
// unit on `JOSH_DESIGN_MODEL` is refused at its stop. A decision written as free prose is not caught:
// an accepted limit.
//
// **The design model and the dispatch match are `scripts/agent/design-consultation.ts`'s** — the
// `issue:plan` / `run:park` check reads the same ones.
//
// **Quiet where there is no main line to hand it from**: a launched session, and a main line already on
// the design model. A delegated unit never reaches this rule — it ends on `SubagentStop`, not `Stop`.

const AUTO_DECIDED = 'Auto-decided:'
const DECISION_COLUMN = '推奨と理由'
const TABLE_CELL = '|'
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
const { DESIGN_MODEL_KEY, UNIT_TYPE, design_model, is_consultation, is_dispatchable, normalized } =
	design_unit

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

function has_decision_table(message: string): boolean {
	return message
		.split('\n')
		.some((line) => line.trimStart().startsWith(TABLE_CELL) && line.includes(DECISION_COLUMN))
}

function is_decision_reply(message: string): boolean {
	return message.includes(AUTO_DECIDED) || has_decision_table(message)
}

// The reply or the prompt carries a design decision. A notice-opened turn's prompt is an earlier
// turn's, whose own stop already answered for it.
function has_signal(
	message: string,
	prompt: string | undefined,
	is_notice_turn: boolean,
	environment: NodeJS.ProcessEnv = process.env,
): boolean {
	if (is_decision_reply(message)) return true
	if (is_notice_turn) return false

	return is_design_prompt(prompt, environment)
}

// From the person's prompt on, not the last notice: a hand-back opening a turn of its own still carries
// the dispatch that preceded it.
function turn_blocks(tail: string): ReadonlyArray<Block> {
	return last_prompt
		.person_turn(tail)
		.split('\n')
		.flatMap((line) => time_transcript_line.parse_line(line)?.blocks ?? [])
}

function is_design_dispatch(block: Block, design: string): boolean {
	if (block.type !== cost_blocks.TOOL_USE_TYPE) return false

	return is_consultation({ name: block.name, input: block.input }, design)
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

// The turn owes no hand-off: a launched session, no dispatch possible or needed, or the unit
// dispatched on the design model this turn.
function is_consulted(tail: string, environment: NodeJS.ProcessEnv = process.env): boolean {
	if (agent_session_role.is_launched(environment)) return true
	const design = design_model(environment)
	if (needs_no_dispatch(tail, design)) return true

	return turn_blocks(tail).some((block) => is_design_dispatch(block, design))
}

// Read at delivery, not import: the hook loads `.env`, which may name the design model.
function reason(environment: NodeJS.ProcessEnv = process.env): string {
	const model = design_model(environment)

	return (
		`⛔ design consultation: this turn decides a design (an \`Auto-decided:\` line, a \`推奨と理由\` table ` +
		`or a \`${PROMPT_WORDS_KEY}\` request word in the prompt) without the \`${UNIT_TYPE}\`. Dispatch it ` +
		`with \`model: "${model}"\` (\`${DESIGN_MODEL_KEY}\`) and \`run_in_background: false\`, then write the ` +
		`decision from its recommendation (\`${DELEGATION}\` → "A design decision goes to the design model").`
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

const design_stop = { has_signal, is_consulted, prompt_hint, reason }

export { design_stop }
