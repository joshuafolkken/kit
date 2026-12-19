import { json_value } from '#scripts/lib/json-value'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'

// A `general-purpose` subagent dispatched without a `model` is given the routine one
// (joshuafolkken/kit#3927, joshuafolkken/kit#9535).
//
// **The omission is the cost, not the dispatch.** A subagent with no `model` inherits the parent's,
// so a routine unit runs on the main line's model — measured at 94 such dispatches on Opus. A named
// agent type carries its own `model` in its definition, so only the catch-all type is in scope; an
// absent `subagent_type` is that type, the harness's default.
//
// **A rewrite, not a refusal**: the remedy is one field on the same call, and a refusal only made the
// run reissue it, so the hook adds `sonnet` and says so; a unit that needs judgment names `opus`
// itself. The reason is delivered only where the rewrite cannot reach the call (the Codex adapter).

// Both spellings of the subagent tool are in use: `Task` (published) and `Agent` (this harness).
const SUBAGENT_TOOLS: ReadonlySet<string> = new Set(['Agent', 'Task'])
const GENERAL_PURPOSE = 'general-purpose'

// A dispatch of the catch-all type — the one whose model is otherwise inherited.
function is_general_purpose(call: GuardedCall): boolean {
	if (!SUBAGENT_TOOLS.has(call.name) || !json_value.is_record(call.input)) return false

	const type = call.input['subagent_type']

	return type === undefined || type === GENERAL_PURPOSE
}

function names_model(call: GuardedCall): boolean {
	const model = json_value.is_record(call.input) ? call.input['model'] : undefined

	return typeof model === 'string' && model.length > 0
}

function is_unnamed_model(call: GuardedCall): boolean {
	return is_general_purpose(call) && !names_model(call)
}

function keeps_model(call: GuardedCall): boolean {
	return is_general_purpose(call) && names_model(call)
}

// The routine model `delegation.md` names for a unit with no judgment in it.
const DEFAULT_MODEL = 'sonnet'

function model_input(call: GuardedCall): Record<string, unknown> | undefined {
	if (!is_unnamed_model(call) || !json_value.is_record(call.input)) return undefined

	return { ...call.input, model: DEFAULT_MODEL }
}

const AGENT_MODEL_NOTE = `ℹ agent model: this \`general-purpose\` subagent named no \`model\`, so it runs on \`${DEFAULT_MODEL}\`. Name \`opus\` for judgment such as a review (\`.claude/skills/workflow-commands/delegation.md\`).`

const AGENT_MODEL_REASON =
	'⛔ agent model: a `general-purpose` subagent with no `model` inherits the parent model. ' +
	'Reissue the call with `model` set — `sonnet` for routine work, `opus` for judgment such as a review. ' +
	'It fires on every occurrence (`.claude/skills/workflow-commands/delegation.md`).'

// `reaches` is every catch-all dispatch, so `rule-value.ts` scores the named-model ones against it.
const ROW = {
	id: 'agent-model',
	is_trigger: is_unnamed_model,
	reason: AGENT_MODEL_REASON,
	decide: (): boolean => true,
	keeps: keeps_model,
	reaches: is_general_purpose,
	rewrite: model_input,
	rewrite_note: AGENT_MODEL_NOTE,
	about: {
		title: 'Subagent model named',
		brief:
			'a `general-purpose` Agent with no `model` → set `model`: `sonnet` for routine work, `opus` for judgment',
		topic:
			'`.claude/skills/workflow-commands/delegation.md` → "A `general-purpose` subagent names its model"',
		fires:
			'an `Agent` / `Task` call of the `general-purpose` type with no `model` — rewritten to `sonnet`. Every occurrence',
		quiet: 'a named agent type, or a `model` set',
	},
}

const agent_model = {
	AGENT_MODEL_NOTE,
	AGENT_MODEL_REASON,
	DEFAULT_MODEL,
	ROW,
	SUBAGENT_TOOLS,
	is_unnamed_model,
	model_input,
}

export { agent_model }
