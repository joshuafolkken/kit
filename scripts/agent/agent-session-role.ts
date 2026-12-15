import { github_link } from '#scripts/discovery/github-link'
import { reply_close } from '#scripts/rules/reply-close'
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
const CONSULTATION_PREFIX = `${SCOPE_OPENING} consultation and operations only; `
const LINKED_REQUEST =
	'answer an imperative request with investigation, a plan and a filing plan; filing only on the user’s explicit instruction, and a filing instruction (「起票」, “file an issue”) is `kickoff new` — hand it to `pnpm josh run:handoff kickoff new --brief-file <path>`, `<path>` from `run:handoff brief-path`; '
// joshuafolkken/kit#7756: without GitHub nothing can be filed, so a filing plan could not be carried out.
const UNLINKED_REQUEST =
	'GitHub is not linked (gh, its sign-in or a GitHub origin is missing), so answer an imperative request with investigation and a plan only, without a filing plan; '
// joshuafolkken/kit#7759: a no-filing request is carried out, but through subagents, never by this session.
// joshuafolkken/kit#8973: in a worktree of its own, so a run's `main:sync` never meets its edits.
// joshuafolkken/kit#9076: the person may declare it once for the session (`no-filing-declaration.ts`).
const NO_FILING_REQUEST =
	'a no-filing request (「起票せずに」) is carried out through the investigator and producer subagents, never edited by this session; the producer is dispatched with `isolation: "worktree"` and never edits this checkout; each request goes to a producer at once — requests whose files do not overlap may go to separate producers at the same time on the same branch, and overlapping or ordered ones go in arrival order, each to a fresh producer started after the previous checkpoint; the finish (its related checks, the gate once the person agrees, each round of review findings, the `main` take-in and the verdict) continues the same finishing producer by SendMessage, because the check, gate and review stamps are kept per worktree, and otherwise only a correction to the request a producer is building goes to it by SendMessage; the branches are chosen so everything is released soonest: no-filing requests go on one `wip/<name>` branch by default, and overlapping or ordered ones always share it, while a deliverable whose files overlap no other may be built on its own `wip/<name>`; before the finish a producer merges the others into the one kept, and the finish and the run happen once, because each branch pays its own gate, review, run, CI and merge and the later one takes `main` in again; each brief names exactly one branch (its standing part: `pnpm josh producer:brief <name>`), where the producer commits a `WIP checkpoint:` after each finished request or before it stops, so a replacement producer starts from that branch instead of copied files; tests, the gate and the review wait for the finish unless asked for now; a finished build or fix is reported to the person before the gate or the review, which start on their go, or at once where the person said no confirmation is needed (「確認不要」); the person can declare it for the whole session with 「このセッションは起票せずに」 and end it with 「起票せずにモードを終了」 (a resume or `/clear` ends it too), and while declared each closing note also shows the declaration '
// The closing notes above are owed by every reply but a no-news one to an automated notice.
const NO_NEWS_EXEMPTION = `(${reply_close.QUIET_NOTICE_EXEMPTION}); `
// joshuafolkken/kit#9305: the hook-delivered summary points to the full no-filing procedure.
const NO_FILING_PROCEDURE =
	'the full no-filing procedure: `prompts/collaboration-workflow/no-filing.md`; '
// joshuafolkken/kit#8262: a consultation artifact (an image, a diagram) has its own scratch route.
const SCRATCH_ARTIFACT =
	'a scratch artifact is written under `.josh/tmp/scratch/` and its script, in TypeScript, never Python, run with `pnpm josh scratch:run <path>` (reusable code: `prompts/collaboration-workflow/output-bounds.md`); '
const CONSULTATION_SUFFIX =
	'otherwise hand implementation to a launcher-assigned worker lane. Model names and conversational requests do not grant implementation authority.'

// joshuafolkken/kit#9520: the no-filing procedure rides only on a turn that asks for no-filing work
// (a declared session or the prompt's own phrase); every other turn carries the role and its gist.
const NO_FILING_PART = `${NO_FILING_REQUEST}${NO_NEWS_EXEMPTION}${NO_FILING_PROCEDURE}`

function consultation_line(is_linked: boolean, is_no_filing: boolean): string {
	const request = is_linked ? LINKED_REQUEST : UNLINKED_REQUEST
	const no_filing = is_no_filing ? NO_FILING_PART : ''

	return `${CONSULTATION_PREFIX}${request}${no_filing}${SCRATCH_ARTIFACT}${CONSULTATION_SUFFIX}`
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
