import { agent_session_role } from '#scripts/agent/agent-session-role'
import { design_consultation as design_unit } from '#scripts/agent/design-consultation'
import type { HookContext } from '#scripts/hooks/hook-context'
import { json_value } from '#scripts/lib/json-value'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { investigator_foreground } from './investigator-foreground'
import { reviewer_foreground } from './reviewer-foreground'

// A `design-consultant` dispatched without `run_in_background: false` is run in the foreground instead
// (joshuafolkken/kit#10014).
//
// **No hook reads a reply before the person sees it**, so a recommendation table written while the unit
// runs in the background is shown first and refused at the stop after. A foreground call leaves the main
// line nothing to write until the unit answers — the one stop before the table is shown. The stop
// (`design-consultation.ts` → `is_answered`) still refuses a table written before the answer.
//
// **The fix is the same call with one field, so the hook makes it** (`guard-remedy.ts`), as
// `reviewer-foreground.ts` does. A launched session is quiet, as the stop is.

const BACKGROUND_FIELD = 'run_in_background'
const FOREGROUND = `\`${BACKGROUND_FIELD}: false\``
const TOPIC =
	'`.claude/skills/workflow-commands/delegation.md` → "A design decision goes to the design model"'
const EARLY_TABLE = `design foreground: a \`${design_unit.UNIT_TYPE}\` running in the background lets a recommendation table reach the person before it answers`

const DESIGN_FOREGROUND_NOTE = `↻ ${EARLY_TABLE}, so the call ran with ${FOREGROUND} (${TOPIC}).`

// Delivered only where the rewrite cannot reach the call.
const DESIGN_FOREGROUND_REASON = `⛔ ${EARLY_TABLE}. Reissue the call with ${FOREGROUND} (${TOPIC}). It fires on every occurrence.`

// Read at delivery, not import: the hook loads `.env`, which may name the design model.
function is_design_call(call: GuardedCall, environment: NodeJS.ProcessEnv = process.env): boolean {
	return design_unit.is_consultation(call, design_unit.design_model(environment))
}

// VS Code's subagent tool declares no `run_in_background` and drops the field (joshuafolkken/kit#6240),
// so the row stands down there as `investigator-foreground.ts` does; the stop still holds the table.
function is_quiet_session(environment: NodeJS.ProcessEnv): boolean {
	return (
		agent_session_role.is_launched(environment) ||
		investigator_foreground.is_vscode_environment(environment)
	)
}

function is_background_design(call: GuardedCall, environment: NodeJS.ProcessEnv): boolean {
	if (is_quiet_session(environment)) return false

	return is_design_call(call, environment) && !reviewer_foreground.is_foreground(call)
}

function foreground_input(
	call: GuardedCall,
	environment: NodeJS.ProcessEnv,
): Record<string, unknown> | undefined {
	if (!is_background_design(call, environment) || !json_value.is_record(call.input)) {
		return undefined
	}

	return { ...call.input, [BACKGROUND_FIELD]: false }
}

const ROW = {
	id: 'design-foreground',
	is_trigger: (call: GuardedCall, context: HookContext): boolean =>
		is_background_design(call, context.env),
	reason: DESIGN_FOREGROUND_REASON,
	decide: (): boolean => true,
	keeps: (call: GuardedCall): boolean =>
		is_design_call(call) && reviewer_foreground.is_foreground(call),
	reaches: (call: GuardedCall): boolean => is_design_call(call),
	rewrite: (
		call: GuardedCall,
		_tail: () => string,
		context: HookContext,
	): Record<string, unknown> | undefined => foreground_input(call, context.env),
	rewrite_note: DESIGN_FOREGROUND_NOTE,
	about: {
		title: 'Design consultant dispatched in the foreground',
		brief:
			'a `design-consultant` Agent without `run_in_background: false` → set `run_in_background: false`',
		topic: TOPIC,
		fires:
			'an `Agent` / `Task` call of the `design-consultant` type on the design model without `run_in_background: false` — rewritten with it, every occurrence',
		quiet: 'a launched session, another agent type, or `run_in_background: false` set',
	},
}

const design_foreground = {
	DESIGN_FOREGROUND_NOTE,
	ROW,
	foreground_input,
	is_background_design,
}

export { design_foreground }
