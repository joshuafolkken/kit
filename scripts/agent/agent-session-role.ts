import { github_link } from '#scripts/discovery/github-link'
import { agent_profile_schema, type AgentRole } from './agent-profile-schema'

// The role an agent session kit launched was launched in — the fact that tells a ship reviewer apart
// from the implementing child whose checkout it reads.
//
// **A reviewer inherits everything else its launcher carries.** The ship supervisor is started by a
// lane child, so the reviewer it launches in the same checkout carries that child's `JOSH_LANE_CHILD`
// mark and its run hold, and nothing in the environment said "this session reviews, it does not
// implement". The context cuts read it as the implementing child, refused its findings `Write`, and the
// cut it then took relaunched a second child beside the supervisor's own repair
// (joshuafolkken/kit#3623). A reviewer is a one-shot session its supervisor is waiting on, so there is
// no process to hand its work to.
//
// **It is set at the one place agent sessions are launched, and on every one of them.** Like
// `agent_headless`, it is composed in `agent_launch_environment.build`; because every profiled launch
// writes its own role, a value inherited from a launcher is always overwritten and a reviewer's mark
// cannot leak into a worker it did not start.
const KEY = 'JOSH_AGENT_ROLE'

type EnvironmentSource = Readonly<Record<string, string | undefined>>

function environment_for(role: AgentRole): Record<string, string> {
	return { [KEY]: role }
}

function is_reviewer(source: EnvironmentSource = process.env): boolean {
	return source[KEY] === agent_profile_schema.REVIEWER
}

function can_implement(source: EnvironmentSource = process.env): boolean {
	return source[KEY] === agent_profile_schema.WORKER
}

// A session a kit launcher started, in any role; the one a person opens is the consultation main line.
function is_launched(source: EnvironmentSource = process.env): boolean {
	return (source[KEY] ?? '') !== ''
}

// The opening every scope line carries, so the hook ledger names all of them as one rule.
const SCOPE_OPENING = 'Session scope:'
const WORKER_LINE = `${SCOPE_OPENING} implementation lane; implementation is permitted by the launcher role.`
// The line rides on every prompt, so it carries only this session's facts and pointers; each rule it
// names lives once, in the document it points to (`principles.md` → "consult-vs-execute",
// `no-filing.md`), and is never restated here.
const CONSULTATION_PREFIX = `${SCOPE_OPENING} consultation and operations only; `
// joshuafolkken/kit#7783, #9166: a filing instruction is `kickoff new`, handed off with a fresh brief path.
const LINKED_REQUEST =
	'an imperative request gets investigation, a plan and a filing plan; file only on explicit instruction, via `pnpm josh run:handoff kickoff new --brief-file <path>` (`<path>` from `run:handoff brief-path`); '
// joshuafolkken/kit#7756: without GitHub nothing can be filed, so a filing plan could not be carried out.
const UNLINKED_REQUEST =
	'GitHub is not linked, so an imperative request gets investigation and a plan only, without a filing plan; '
// joshuafolkken/kit#9520: the no-filing pointer rides only on a turn that asks for no-filing work
// (a declared session or the prompt's own phrase); the procedure is read from its one document.
const NO_FILING_PART =
	'no-filing work (「起票せずに」) goes to the investigator and producer subagents, never edited here; read `prompts/collaboration-workflow/no-filing.md` before the first dispatch; '
const CONSULTATION_SUFFIX =
	'implementation goes to a worker lane: `prompts/collaboration-workflow/principles.md` → "consult-vs-execute".'

function consultation_line(is_linked: boolean, is_no_filing: boolean): string {
	const request = is_linked ? LINKED_REQUEST : UNLINKED_REQUEST
	const no_filing = is_no_filing ? NO_FILING_PART : ''

	return `${CONSULTATION_PREFIX}${request}${no_filing}${CONSULTATION_SUFFIX}`
}

// `is_linked` is read only outside a worker lane, the one scope whose line depends on it.
function scope_line(
	source: EnvironmentSource = process.env,
	is_linked: () => boolean = github_link.is_linked,
	is_no_filing = false,
): string {
	if (can_implement(source)) return WORKER_LINE

	return consultation_line(is_linked(), is_no_filing)
}

const agent_session_role = {
	KEY,
	SCOPE_OPENING,
	can_implement,
	env_for: environment_for,
	is_launched,
	is_reviewer,
	scope_line,
}

export { agent_session_role }
