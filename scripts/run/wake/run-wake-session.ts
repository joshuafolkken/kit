import { agent_argv, type AgentArgvResult } from '#scripts/agent/agent-argv'
import {
	agent_role_profile,
	type AgentProfile,
	type AgentProvider,
	type ProfileResult,
} from '#scripts/agent/agent-role-profile'
import { agent_safe_text } from '#scripts/agent/agent-safe-text'
import { claude_agent_argv } from '#scripts/agent/claude-agent-argv'
import { backlogrun_launch } from '#scripts/backlog/backlogrun-launch'
import { run_invocation } from '#scripts/run/carry/run-invocation'
import { detached_launch, type LaunchArgv } from '#scripts/run/detached-launch'
import { ts_entry_loader } from '#scripts/run/ts-entry-loader'
import { run_wake_caffeinate } from './run-wake-caffeinate'

// How the supervisor starts things: the next agent session, and — at `--start` — its own detached
// self. Both go through one `launch`, because the two differ only in what is being run.
//
// **The launch itself is `detached-launch.ts`'s**, because a delegated child dispatched into a lane
// needs the same mechanism and none of the invocation parsing this supervisor needs. What stays here
// is the constants naming the agent CLI and the two argument vectors this supervisor composes.
//
// **The invocation grammar is `run-invocation.ts`'s**, imported rather than restated, because
// `run-carry.ts` reads the same grammar to say which of a `backlogrun`'s named issues are still
// outstanding. The invocation handed to the agent CLI is composed out of that module's own constants
// and validated integers; a judgment handoff adds the driver's result after that validated invocation.
//
// **The agent CLI is a constant, not configuration, and it is the Claude adapter's constant.** An
// environment variable would put the choice of *which binary runs* in reach of anything that can set
// an environment — and this binary runs unattended, overnight, in the person's own checkout with the
// person's own credentials. Shape-checking the name does not address that; removing the choice does.
// The two names below are aliases of that one constant rather than a second copy of it.
//
// **The waker adds nothing to what may be run.** The argument vector is the constant command plus an
// invocation rebuilt to say exactly what the record said, and nothing here writes a label: `auto-ok`
// arrives only through `issue:file`'s default, so a woken session is offered by exactly the rules the
// first one was. A pool that grew across the seam is `backlogrun-steps.md` → "What one invocation
// approves", not the waker's doing.
const WAKE_COMMAND = claude_agent_argv.AGENT_COMMAND
const WAKE_FLAGS = claude_agent_argv.AGENT_FLAGS
const LOOP_FLAG = '--loop'
const INTERVAL_FLAG = '--interval'
const SUPERVISOR_SESSION = 'run-wake-supervisor'

function scheduler_profile(): AgentProfile | undefined {
	const resolved = agent_role_profile.resolve(agent_role_profile.SCHEDULER)

	agent_role_profile.warn_of_default()
	if (resolved.kind === 'profile') return resolved.profile

	console.error(resolved.note)

	return undefined
}

// The scheduler profile of the provider a run was started on, whatever session the command was typed in
// (joshuafolkken/kit#3804).
function chosen_profile(provider: AgentProvider): ProfileResult {
	const environment = backlogrun_launch.chosen_environment(provider)

	return agent_role_profile.resolve(agent_role_profile.SCHEDULER, environment)
}

// **A Claude supervisor clears an inherited Codex session key**, so one started from a command typed in
// a Codex session does not read itself as both.
function supervisor_environment(profile: AgentProfile): Record<string, string | undefined> {
	return profile.provider === 'openai'
		? { CODEX_THREAD_ID: SUPERVISOR_SESSION }
		: { CLAUDE_CODE_CHILD_SESSION: SUPERVISOR_SESSION, CODEX_THREAD_ID: undefined }
}

// **What comes back is always the rebuilt text, and it is refused unless it matches the record.** The
// two requirements are separate. Returning the rebuilt string is what severs the flow from the file;
// requiring it to match is what keeps the wake usable, because the woken session hands its prompt
// straight back to `run:carry --begin`, where `is_handed_off_to` compares it to the record character
// for character. A record the rebuild would rewrite — odd spacing, or a value written `05` — is
// therefore refused here, and the supervisor stops at once with a note, where waking on it would launch
// three sessions that each decline to claim the record and take half an hour to say so.
//
// It goes on the command line last and as one argument, never interpolated into a command string: it is
// the prompt the woken session is given, not a list of arguments to the agent CLI. The split happens
// here, to read the record; the pieces are one argument again before they leave.
function safe_invocation(invocation: string): string | undefined {
	if (!detached_launch.is_safe_value(invocation)) return undefined

	const rebuilt = run_invocation.rebuild(invocation)

	return rebuilt === invocation ? rebuilt : undefined
}

// **The two failure modes are kept apart, not folded into one `undefined`.**
// An unmatched or unsafe invocation is `undefined` and the caller names it as one; a rejected effort
// override carries the role resolver's own note through the `rejected` variant, so a
// `JOSH_SCHEDULER_EFFORT` typo is reported as the env typo it is rather than as unreadable carried text.
// **`session_id` forces the woken session's transcript id, and only where a work tree is given.** A
// wake always resolves both a profile and the primary checkout, so it
// reaches the `with_profile_in` branch; the cwd-less branch stays for callers that force nothing.
function profiled_argv(
	invocation: string,
	profile: AgentProfile,
	cwd?: string,
	session_id?: string,
): AgentArgvResult {
	return cwd === undefined
		? agent_argv.with_profile(invocation, profile)
		: agent_argv.with_profile_in(invocation, profile, cwd, session_id)
}

function resolved_argv(invocation: string, cwd?: string): AgentArgvResult {
	return cwd === undefined
		? agent_argv.resolve(invocation, agent_role_profile.SCHEDULER)
		: agent_argv.resolve_in(invocation, agent_role_profile.SCHEDULER, cwd)
}

// **Handoff material is made safe to launch rather than refused.** It is the driver's own output, not
// the record, so every control character but a newline becomes a space (`printable`) — the sections it
// carries keep their lines (joshuafolkken/kit#5920) — and the prompt is cut at the cap `is_safe_prompt`
// enforces. The driver puts its verdict, resume line and sections first, so the cut only ever shortens
// the details. The check itself is untouched: the argv still passes `is_safe_argv` before anything is
// spawned.
function handoff_prompt(matched: string, material: string): string {
	return `${matched}\nDriver handoff: ${agent_safe_text.printable(material)}`.slice(
		0,
		agent_safe_text.MAX_PROMPT_LENGTH,
	)
}

function wake_argv(
	invocation: string,
	profile?: AgentProfile,
	cwd?: string,
	session?: string | { id: string; material: string },
): AgentArgvResult | undefined {
	const matched = safe_invocation(invocation)
	if (matched === undefined) return undefined
	const prompt = typeof session === 'object' ? handoff_prompt(matched, session.material) : matched
	const session_id = typeof session === 'object' ? session.id : session

	return profile === undefined
		? resolved_argv(prompt, cwd)
		: profiled_argv(prompt, profile, cwd, session_id)
}

// Re-invoking this very script under the same runner, which is what makes the supervisor outlive the
// session that started it. `execArgv` is carried across, and the tsx loader is added when it is missing
// (`ts-entry-loader.ts`, joshuafolkken/kit#6401) — the dist launcher leaves none, and without one the
// detached process fails on the entry's extensionless imports.
//
// **The interval is forwarded rather than dropped.** `--start --interval 15` accepts the flag, so a
// supervisor that then polled at the default would be silently ignoring what it was told.
function supervisor_argv(script_path: string, interval?: string): LaunchArgv {
	const chosen = interval === undefined ? [] : [INTERVAL_FLAG, interval]

	return {
		command: process.execPath,
		args: [...ts_entry_loader.loader_argv(process.execArgv), script_path, LOOP_FLAG, ...chosen],
	}
}

// **`ensure_log`, `is_safe_argv` and `launch` are re-exported rather than reimplemented.** They are
// `detached-launch.ts`'s; naming them here keeps `run:wake`'s own callers reading one namespace, and
// there is exactly one implementation behind both names.
const run_wake_session = {
	INTERVAL_FLAG,
	LOOP_FLAG,
	WAKE_COMMAND,
	WAKE_FLAGS,
	ensure_log: detached_launch.ensure_log,
	is_safe_argv: detached_launch.is_safe_argv,
	keep_awake: run_wake_caffeinate.keep_awake,
	launch: detached_launch.launch,
	chosen_profile,
	scheduler_profile,
	supervisor_argv,
	supervisor_environment,
	wake_argv,
}

export type { LaunchRequest, LaunchResult } from '#scripts/run/detached-launch'
export { run_wake_session }
