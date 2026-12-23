import { agent_model_alias } from '#scripts/agent/agent-model-alias'
import { hook_decision } from '#scripts/josh/hook-decision'
import { cli_entry } from '#scripts/lib/cli-entry'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'

// The `PostToolUse` hook on the Agent tool: hands the main line the `name (Model version)` to write
// when a reply names the subagent. The model is the launch result's `resolvedModel`, never the alias
// the call asked for.

const HOOK_EVENT_NAME = 'PostToolUse'
const COMMAND = 'subagent:model-notice'
// The type Claude Code runs when the call names none.
const DEFAULT_TYPE = 'general-purpose'
// `claude-<family>-<major>[-<minor>][-<release date>]`.
const CLAUDE_ID = new RegExp(
	String.raw`^${agent_model_alias.CLAUDE_ID_PREFIX}(?<initial>[a-z])(?<rest>[a-z]*)-(?<version>\d{1,2}(?:-\d{1,2})?)(?:-\d{8})?$`,
	'u',
)

const payload_schema = z.object({
	tool_input: z.object({ subagent_type: z.string().min(1).optional() }),
	tool_response: z.object({ resolvedModel: z.string().min(1) }),
})

// `claude-fable-5-2` → `Fable 5.2`; an id of any other shape is shown as it is.
function display_name(model: string): string {
	return model.replace(
		CLAUDE_ID,
		(_id, initial: string, rest: string, version: string) =>
			`${initial.toUpperCase()}${rest} ${version.replace('-', '.')}`,
	)
}

function notice(raw_payload: string): string | undefined {
	const payload = json_value.parse_with(raw_payload, payload_schema)
	if (payload === undefined) return undefined

	const name = payload.tool_input.subagent_type ?? DEFAULT_TYPE
	const label = `${name} (${display_name(payload.tool_response.resolvedModel)})`

	return `When a reply names this subagent, write \`${label}\` on every mention, the close line included: the model that ran, not the alias requested.`
}

function respond(raw_payload: string): void {
	const context = notice(raw_payload)
	if (context === undefined) return

	const output = { hookEventName: HOOK_EVENT_NAME, additionalContext: context }

	process.stdout.write(`${JSON.stringify({ hookSpecificOutput: output })}\n`)
}

const subagent_model_notice = { display_name, notice }

if (cli_entry.is_main(import.meta.url)) {
	await hook_decision.respond_from_stdin(COMMAND, respond)
}

export { subagent_model_notice }
