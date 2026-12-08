import { randomUUID } from 'node:crypto'
import type { AgentProfile } from '#scripts/agent/agent-role-profile'
import { backlogrun_launch } from '#scripts/backlog/backlogrun-launch'
import { lane_close } from '#scripts/lane/lane-close'
import { lane_withdraw_closed } from '#scripts/lane/lane-withdraw-closed'
import { poll } from '#scripts/lib/poll'
import { run_carry, type CarryOwner, type RunCarry } from '#scripts/run/carry/run-carry'
import { run_carry_session } from '#scripts/run/carry/run-carry-session'
import { run_event_setup } from '#scripts/run/event/run-event-setup'
import { run_headless } from '#scripts/run/headless/run-headless'
import { run_wake_codex } from './run-wake-codex'
import type { WakeContext } from './run-wake-describe'
import { run_wake_driver } from './run-wake-driver'
import { run_wake_handoff } from './run-wake-handoff'
import type { LoopPorts } from './run-wake-loop'
import { run_wake_resume } from './run-wake-resume'
import { run_wake_session, type LaunchResult } from './run-wake-session'

// The production ports of the supervisor's loop (`run-wake-loop.ts` → `LoopPorts`), and the session
// launch they wake through.

// **The note covers both ways `wake_argv` answers `undefined`**, because it cannot tell them apart and
// a message that named only the first would accuse a legitimate invocation of carrying unsafe text.
// The second is the one a person actually meets: a `queue` whose references carry a `owner/repo#`
// prefix is a grammar this supervisor does not rebuild, and `queue.md` → "The session boundary" is why
// such a queue begins no record in the first place.
const UNSAFE_INVOCATION_NOTE =
	'the carried invocation is not one this supervisor can continue — it is neither a backlogrun nor a queue it can rebuild, or it carries text that may not be passed to a command line'

function note_to_stderr(note: string): void {
	console.error(`wake: ${note}`)
}

// **A session that started is said on the stream.** The driver's `waiting on judgment` is the moment it
// asked; from here a session is at work on the answer, until the supervisor's next hand-off.
function say_session_running(context: WakeContext): void {
	run_event_setup.emit_to(context.event_target, run_event_setup.STAGE.SESSION, new Date())
}

function session_owner(
	context: WakeContext,
	profile: AgentProfile,
	session_id: string,
): CarryOwner {
	return run_wake_handoff.session_owner({
		worktree: context.worktree,
		session_id,
		provider: profile.provider,
	})
}

interface Session {
	id: string
	material: string
	// The headless mark is what lets the stop hook hold this session's turn open while its lanes run —
	// under `claude -p` a turn-end is the process's end (`run-headless.ts`).
	environment: Record<string, string>
}

function launch_session(
	context: WakeContext,
	invocation: string,
	profile: AgentProfile,
	session: Session,
): LaunchResult {
	const built = run_wake_session.wake_argv(invocation, profile, context.worktree, session)

	if (built === undefined) return { kind: 'failed', note: UNSAFE_INVOCATION_NOTE }
	if (built.kind === 'rejected') return { kind: 'failed', note: built.note }

	const target = {
		cwd: context.worktree,
		env: session.environment,
		log_path: run_wake_codex.log_path(context, session.id, profile),
	}
	if (profile.provider === 'openai') note_to_stderr(`session output: ${target.log_path}`)

	return run_wake_session.launch({ argv: built.argv, ...target, profile }, note_to_stderr)
}

// **A triage session takes no record** (joshuafolkken/kit#7120): its process is named on the driver's
// kept resume line instead, so the driver this supervisor runs next holds back what that triage could
// change until the process has ended. It starts marked as beside the driver, so its turn-end never
// cuts the record the supervisor still owns (`run-headless.ts`).
function wake_beside(
	context: WakeContext,
	invocation: string,
	profile: AgentProfile,
	session: Session,
): LaunchResult {
	const result = launch_session(context, invocation, profile, session)
	const read = run_carry.read_carry(context.carry_target)

	if (result.kind === 'launched' && read.kind === 'carried') {
		run_wake_resume.name_beside(context.carry_target, read.carry, result.pid)
	}

	return result
}

function wake_session(
	context: WakeContext,
	invocation: string,
	profile: AgentProfile,
	session: Session,
): LaunchResult {
	const result = launch_session(context, invocation, profile, session)

	if (result.kind === 'launched') {
		run_wake_handoff.hand_on(
			context.carry_target,
			session_owner(context, profile, session.id),
			result.pid,
		)
		say_session_running(context)
	}

	return result
}

// The lanes the supervisor ends each pass: closes left incomplete, and lanes whose issue was closed as
// not planned (`lane-withdraw-closed.ts`), each withdrawal said on stderr.
async function retry_closes(): Promise<void> {
	await lane_close.retry_closes()
	const notes = await lane_withdraw_closed.withdraw_closed()

	for (const note of notes) note_to_stderr(note)
}

function is_session_at_work(carry: RunCarry): boolean {
	return run_carry.is_held_by_another(carry) && run_wake_handoff.has_session_begun(carry)
}

type SessionPorts = Pick<LoopPorts, 'new_session_id' | 'hand_off' | 'wake' | 'wake_beside'>

function session_ports(context: WakeContext, profile: AgentProfile): SessionPorts {
	return {
		new_session_id: () => randomUUID(),
		hand_off: (session_id) => {
			run_wake_handoff.hand_to(context.carry_target, session_owner(context, profile, session_id))
		},
		wake: (invocation, session_id, material) =>
			wake_session(context, invocation, profile, {
				id: session_id,
				material,
				environment:
					profile.provider === 'openai'
						? { ...run_headless.environment(), [run_carry_session.KEY]: session_id }
						: run_headless.environment(),
			}),
		wake_beside: (invocation, session_id, material) =>
			wake_beside(context, invocation, profile, {
				id: session_id,
				material,
				environment: run_headless.beside_environment(),
			}),
	}
}

// **A record this supervisor owns itself is not a session at work.** A failed driver leaves the record
// adopted for this process, so reading that owner as live would have every restarted pass wait on
// itself and never drive again.
//
// `is_code_stale` defaults to never: only the supervisor's own `--loop` watches its code
// (`run-wake-code.ts`).
function ports_for(
	context: WakeContext,
	profile: AgentProfile,
	is_code_stale: () => Promise<boolean> = async () => false,
): LoopPorts {
	function is_planning(): boolean {
		return backlogrun_launch.running_parent(context.git_directory) !== undefined
	}

	return {
		is_code_stale,
		refresh: () => {
			run_wake_codex.refresh(context)
		},
		session_failure: () => run_wake_codex.failure(context),
		read_carry: () => run_wake_codex.read_carry(context),
		is_owner_live: (read) => read.kind === 'carried' && is_session_at_work(read.carry),
		has_work: async () => true,
		...session_ports(context, profile),
		drive: async () => await run_wake_driver.drive(context.carry_target, poll.sleep, is_planning),
		sleep: poll.sleep,
		now: () => new Date(),
		retry_closes,
	}
}

const run_wake_ports = { note_to_stderr, ports_for }

export { run_wake_ports }
