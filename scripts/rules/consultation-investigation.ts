import { agent_consultation_model } from '#scripts/agent/agent-consultation-model'
import { agent_provider, type AgentProvider } from '#scripts/agent/agent-provider'
import { agent_role_profile } from '#scripts/agent/agent-role-profile'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { investigation_reads } from '#scripts/delegation/investigation-reads'
import type { GuardRun } from '#scripts/josh/hook-decision'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { broad_investigation } from './broad-investigation'
import { broad_investigation_shell } from './broad-investigation-shell'
import type { DeliveredRule, RuleAbout } from './delivered-rules'
import { main_model_reader } from './main-model'

// A consultation main line refuses its own broad investigation (joshuafolkken/kit#5351).
//
// **The rate is the cost, not the reading.** The consultation main line (Opus by default, Fable or
// Codex Astra where a person picks one) pays its rate for every byte it reads, so a survey, a tree
// search or a long read goes to a subagent on the provider's investigation model. A narrow check of
// one cited line stays in the main line, so it can still verify what the unit returned.
//
// **It fires on every occurrence**: the remedy is the same reading through a unit, so a refusal costs
// one round trip and never wedges the run. A launched session is never refused.

const { ANTHROPIC_PROVIDER, OPENAI_PROVIDER } = agent_provider
const { READ_LINE_CAP, is_broad_investigation, is_delegated_investigation } = broad_investigation
const { is_location_search } = broad_investigation_shell
const BASH = 'Bash'
const DELEGATION = '.claude/skills/workflow-commands/delegation.md'
const TOPIC = `\`${DELEGATION}\` → "A consultation main line hands its investigation to a unit"`
// joshuafolkken/kit#9215: the board frame render is how the main line reads a worktree's terminal UI change.
const FRAME_RENDER = '`run:board --frame` in a worktree'
const NARROW_EXAMPLE = `\`Read\` of a file or an \`offset\` / \`limit\` range <= ${String(READ_LINE_CAP)} lines, \`grep -n <pattern> <one file>\`, ${FRAME_RENDER}`

const QUIET = `a launched session (lane, reviewer, scheduler), a delegated unit, a main line at or below the investigation rate (Sonnet, Haiku, Sol), on another provider's or an unnamed model, or a narrow check (${NARROW_EXAMPLE})`

type Satisfied = (tail: string, call: GuardedCall, run: GuardRun) => boolean

// The provider's name opens the reason, so the Claude and Codex rows keep distinct signatures while
// the ledger label (the opening up to its colon) carries no model name.
const PROVIDER_LABEL: Readonly<Record<AgentProvider, string>> = {
	[ANTHROPIC_PROVIDER]: 'Claude',
	[OPENAI_PROVIDER]: 'Codex',
}

// joshuafolkken/kit#9981: only the Claude row lets a locating search through, within the window.
const LOCATE_NOTE: Readonly<Record<AgentProvider, string>> = {
	[ANTHROPIC_PROVIDER]: ', `-l` locating ≤2 search turns',
	[OPENAI_PROVIDER]: '',
}

function opening(provider: AgentProvider): string {
	return `⛔ consultation investigation (${PROVIDER_LABEL[provider]})`
}

function reason(provider: AgentProvider, dispatch: string): string {
	const model = agent_role_profile.investigation_model(provider)

	return (
		`${opening(provider)}: hand broad investigation to ${dispatch} on \`${model}\`; ` +
		`it cites \`file:line\`. ` +
		`Narrow checks stay here — ${NARROW_EXAMPLE}${LOCATE_NOTE[provider]}. Fires on every occurrence (\`${DELEGATION}\`).`
	)
}

// The opening before the provider's name led it, written through its colon so an old refusal carries
// the same label. It named the default of its day, so the ids stay as they were recorded.
const FORMER_MODEL: Readonly<Record<AgentProvider, string>> = {
	[ANTHROPIC_PROVIDER]: 'claude-sonnet-5-5',
	[OPENAI_PROVIDER]: 'gpt-6.1-sol',
}

function former_reason(provider: AgentProvider, dispatch: string): string {
	return `⛔ consultation investigation → ${dispatch} on \`${FORMER_MODEL[provider]}\`:`
}

// The consultation main line is the session no kit launcher started (joshuafolkken/kit#6901), told
// apart by its launch, not its model: it runs on Opus, the same model a lane does. A launched session
// has its reading budgeted by its own guards, and a delegated unit — the Fable `design-consultant`
// among them — has no `Agent` tool to hand the reading to. A main line on another provider's model
// is the other row's, and one at or below the investigation rate has nothing cheaper to hand to; an
// unnamed model stays silent rather than guessing.
function is_handed_on(provider: AgentProvider, model: string | undefined): boolean {
	return model !== undefined && agent_consultation_model.rated_provider(model) === provider
}

function not_consulted_on(provider: AgentProvider): Satisfied {
	return function not_consulted(tail: string, _call: GuardedCall, run: GuardRun): boolean {
		if (run.is_unit === true || agent_session_role.is_launched(run.context.env)) return true

		return !is_handed_on(provider, main_model_reader.main_model(tail, run.model))
	}
}

// joshuafolkken/kit#9981: a search printing file names only stays in the main line within the
// `investigation` guard's 2-search-turn window (`delegation.md`), its count reused rather than
// kept again; the turn that reaches the window's end is refused. Claude only — the count reads a
// Claude transcript, so a Codex tail would never reach the end of the window.
function is_located_in_window(tail: string, call: GuardedCall, run: GuardRun): boolean {
	if (call.name !== BASH || !is_location_search(time_shell.bash_command(call.input))) return false
	const { searches } = investigation_reads.tally_of(tail, undefined, [], run.context.cwd)

	return !investigation_reads.is_at_search_threshold(searches)
}

function satisfied_on(provider: AgentProvider): Satisfied {
	const is_not_consulted = not_consulted_on(provider)
	if (provider !== ANTHROPIC_PROVIDER) return is_not_consulted

	return function satisfied(tail: string, call: GuardedCall, run: GuardRun): boolean {
		return is_not_consulted(tail, call, run) || is_located_in_window(tail, call, run)
	}
}

function row(
	id: string,
	provider: AgentProvider,
	dispatch: string,
	about: RuleAbout,
): DeliveredRule {
	return {
		id,
		is_trigger: is_broad_investigation,
		// Read at delivery, not import: the hook loads `.env`, which may name the investigation model,
		// only after the rows are imported.
		get reason(): string {
			return reason(provider, dispatch)
		},
		get former_reasons(): ReadonlyArray<string> {
			return [former_reason(provider, dispatch)]
		},
		already_satisfied: satisfied_on(provider),
		decide: (): boolean => true,
		keeps: is_delegated_investigation,
		about,
	}
}

const ROW = row('consultation-investigation', ANTHROPIC_PROVIDER, 'an `investigator`', {
	title: 'Consultation main line delegates investigation (Claude)',
	brief:
		'`Glob` / a tree `Grep` / a `Read` over 200 lines on the consultation main line → dispatch an `investigator`',
	topic: TOPIC,
	fires:
		'a broad investigation call — `Glob`, `WebFetch`, a `Read` past the line cap, a tree `Grep` or shell search, an investigation dispatch inheriting the model — on the consultation main line on Opus or Fable. Every occurrence',
	quiet: `${QUIET}, or a \`grep -rl\` / \`rg -l\` locating search (piped to \`head\` included) within the 2-search-turn window`,
})

const CODEX_ROW = row('consultation-investigation-codex', OPENAI_PROVIDER, 'a Codex subagent', {
	title: 'Consultation main line delegates investigation (Codex)',
	brief:
		'a broad shell search on the Codex consultation main line → hand it to a Codex subagent that cites `file:line`',
	topic: TOPIC,
	fires:
		'a broad shell investigation on the consultation main line on Codex Astra. Every occurrence',
	quiet: QUIET,
})

const consultation_investigation = { CODEX_ROW, ROW }

export { consultation_investigation }
