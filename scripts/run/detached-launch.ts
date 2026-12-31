import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process'
import { closeSync, constants, openSync, writeSync } from 'node:fs'
import { Socket } from 'node:net'
import type { Interface } from 'node:readline'
import { agent_launch_environment } from '#scripts/agent/agent-launch-environment'
import { agent_profile_schema, type AgentProfile } from '#scripts/agent/agent-profile-schema'
import { agent_safe_text } from '#scripts/agent/agent-safe-text'
import { codex_launch_identity } from '#scripts/agent/codex-launch-identity'
import { agent_session_environment } from '#scripts/josh/agent-session-environment'
import { stamp_file } from '#scripts/josh/stamp-file'
import { launch_priority } from '#scripts/run/launch-priority'
import { attached_log } from './attached-log'

// Starting a process that outlives this one, and keeping what it writes.
//
// **It is its own module because two callers need the launcher and only one the parsing.** The
// supervisor and a delegated child launched into a lane both launch detached sessions. A copy would be
// the clone `CLAUDE.md` prohibits — and this is the shape of clone that fails silently, because the
// copy that drifts is the one that forgets to strip the parent session's environment and dies at its
// first API request with nothing naming the cause.
//
// **What is shared is the mechanism, never the argument vector.** Each caller composes its own
// `LaunchArgv` out of its own constants and validated values — `run-wake-session.ts` rebuilds a
// `backlogrun` invocation, `lane-dispatch.ts` composes a `fullrun #<N>` out of a digits-only issue
// number — and this module refuses one that carries anything a command line has no business holding.

const NO_PID_NOTE = 'the process started without a pid'
const SETTLED_EXIT_CODE = 0
const UNSAFE_NOTE =
	'the wake command or its arguments are empty, over length, or contain characters that are not safe to execute'

// Provider adapters own commands and flags. At this boundary the Codex adapter binds the launcher's
// explicit lane identity to shell configuration before the final argv safety check.
// **The inputs that reach `spawn` are validated rather than trusted, and that is a control rather than
// a formality.** Two things already bound this — the argument vector never goes through a shell, so
// there is no shell to inject into, and the invocation travels as exactly one argv element rather than
// being interpolated into a command string — but neither is visible at the call site, and "it cannot be
// exploited the way this is written today" is an argument, not a check. A later edit that added
// `shell: true` would silently turn both into nothing.
//
// A NUL byte is what `execve` treats as the end of a string, so a value carrying one executes as a
// prefix of itself; the other control characters have no business in a command line and their presence
// means the value did not come from where it was supposed to. **An agent's prompt is the one element a
// line break belongs in** — a ship-stop prompt carries the failed output's lines — so a vector marked
// `ends_with_prompt` lets it into its last element alone (joshuafolkken/kit#3964).
//
// The shared value validation lives with the role policy so environment overrides and argv elements
// cannot disagree about which control characters or lengths are safe.
interface LaunchArgv {
	command: string
	args: ReadonlyArray<string>
	// Set by an agent argv builder, whose prompt is the last element: that one element may carry line
	// breaks (`is_safe_prompt`), and every other element is checked as before.
	ends_with_prompt?: boolean
}

type LaunchResult = { kind: 'launched'; pid: number } | { kind: 'failed'; note: string }
// `settled` marks a result answered at the child's settling line (`LaunchRequest.settles`), before it
// exited; its `exit_code` is then the success the line stands for.
type AttachedLaunchResult =
	| { kind: 'completed'; pid: number; exit_code: ChildProcess['exitCode']; settled?: true }
	| { kind: 'failed'; note: string }

interface LaunchRequest {
	argv: LaunchArgv
	cwd: string
	// Where to keep what the child writes. **Absent means the output is discarded**, which is what a
	// caller with nowhere to write gets — the log is an improvement on the diagnosis, never a
	// precondition for starting a session.
	log_path?: string | undefined
	// Extra variables to set on the child, spread **after** the parent-session strip below, so a caller
	// can hand the child a fact the inherited environment does not carry — a dispatched lane child's mark
	// among them. Setting it here rather than mutating `process.env` keeps the
	// launcher's own environment untouched, and spreading it last means an explicit value wins over an
	// inherited one of the same name.
	env?: Readonly<Record<string, string | undefined>>
	// Resolved before this provider-independent launcher is called. It is launch metadata, not an
	// argument source: the provider adapter already placed the same model and effort in `argv`.
	profile?: AgentProfile | undefined
	// An attached launch answers at the first output line this accepts rather than at the child's exit,
	// which goes on without being waited for — a child whose work ends at a final line, then spends its exit on hooks
	// (joshuafolkken/kit#9616). A detached launch never reads it.
	settles?: ((line: string) => boolean) | undefined
}

const { is_safe_prompt, is_safe_value } = agent_safe_text
const LAST = -1

// An agent vector's prompt, the last element, may break lines; every other element is a value.
function is_safe_element(argv: LaunchArgv, value: string, index: number): boolean {
	const is_prompt = argv.ends_with_prompt === true && index === argv.args.length + LAST

	return is_prompt ? is_safe_prompt(value) : is_safe_value(value)
}

// The single gate every argument vector passes before it reaches the operating system, whoever
// composed it.
function is_safe_argv(argv: LaunchArgv): boolean {
	return (
		is_safe_value(argv.command) &&
		argv.args.every((value, index) => is_safe_element(argv, value, index))
	)
}

function note_of(error: unknown): string {
	return error instanceof Error ? error.message : JSON.stringify(error)
}

function launched(pid: number): LaunchResult {
	return { kind: 'launched', pid }
}

// **Appended to without following a symlink, and refused unless the file is this account's own.** The
// path is deterministic — the temp directory plus a digest of the repository — so on a shared `/tmp`
// anyone who knows the checkout can work it out and pre-create it. `O_NOFOLLOW` is what stops the
// append landing wherever a symlink pointed, and the ownership test is the second half, against a
// plain file another account left at the same path. It is `stamp_file`'s own test rather than a second
// copy of one, and together the two give this file the defense `write_exclusively` already gives the
// wake and carry records beside it.
//
// `LOG_MODE` applies on creation alone, which is why the ownership test is not redundant: a file this
// account already owns is trusted whatever mode it carries, and one it does not is refused outright.
// eslint-disable-next-line no-bitwise -- POSIX open flags are a bit field; `||` here would be a bug
const LOG_FLAGS = constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW
const LOG_MODE = 0o600

function profile_suffix(profile: AgentProfile | undefined): string {
	return profile === undefined ? '' : ` · ${agent_profile_schema.describe(profile)}`
}

// One line in front of each launch, so the sessions started into one file can be told apart. The
// child's own pid is not known until `spawn` returns, and a header written afterwards would race the
// child's first output; the time and the launching process separate the runs.
function log_header(argv: LaunchArgv, profile?: AgentProfile): string {
	const stamp = new Date().toISOString()

	return `\n=== ${stamp} · started by process ${String(process.pid)} · ${argv.command}${profile_suffix(profile)} ===\n`
}

function opened_log(log_path: string, on_error: (note: string) => void): number | undefined {
	const descriptor = openSync(log_path, LOG_FLAGS, LOG_MODE)

	if (!stamp_file.is_own_regular_file(log_path)) {
		closeSync(descriptor)
		// Worded for both callers: `ensure_log` reaches this from `--list` and `--stop`, where nothing
		// has been launched and "the session output is discarded" would describe an event that did not
		// happen. What holds on every path is that nothing is kept there.
		on_error(`${log_path} is not this account's own file, so nothing is kept there`)

		return undefined
	}

	return descriptor
}

// **The header is written by the launch and by nothing else.** Opening the file and announcing a
// launch into it are separate, so `ensure_log` below can create the file the moment its path is named,
// and a log nothing has launched into stays empty rather than carrying a header for a session that
// never ran.
//
// **It swallows its own failure, because a log failure is never a failed launch.** Reached from
// `launch`'s `try` it would answer `failed` instead and leave a cut `backlogrun` asleep — the one
// outcome `open_log`'s comment below rules out.
function stamped(
	descriptor: number | undefined,
	argv: LaunchArgv,
	profile: AgentProfile | undefined,
	on_error: (note: string) => void,
): void {
	if (descriptor === undefined) return

	try {
		writeSync(descriptor, log_header(argv, profile))
	} catch (error) {
		on_error(`the session log could not be written: ${note_of(error)}`)
	}
}

// **Opening the log is allowed to fail, and a failure is not a failed launch.** A temp directory that
// cannot be written to is a reason to lose the diagnosis, never a reason to leave the run asleep — so
// this answers `undefined` and the spawn goes ahead discarding output.
//
// **It says so rather than failing quietly, though.** `--list` and every warning name this path
// unconditionally, so a silent failure would send a person to a file holding nothing of this run.
function open_log(
	log_path: string | undefined,
	on_error: (note: string) => void,
): number | undefined {
	if (log_path === undefined) return undefined

	try {
		return opened_log(log_path, on_error)
	} catch (error) {
		on_error(`the session log at ${log_path} could not be opened: ${note_of(error)}`)

		return undefined
	}
}

// **The file exists because its path was resolved, not because something launched into it.**
// `--list`, the already-running branch of `--start` and every warning name this path unconditionally,
// so creating it where it is named is what makes the name a promise the reader can check: an empty
// log says "this supervisor started nothing", which is an answer, where a missing one says nothing at
// all.
//
// **No header is written here**, because nothing has been launched — see `stamped` above.
function ensure_log(log_path: string, on_error: (note: string) => void): void {
	const descriptor = open_log(log_path, on_error)

	if (descriptor !== undefined) closeSync(descriptor)
}

// **`detached` is what puts the child outside the conversation, and discarding its output is no part
// of that.** A process left attached is a child of the agent session,
// and the session cut is exactly the moment this has to survive — so a supervisor that the harness
// backgrounds, the way `run:progress` is backgrounded, would die at the one event it exists to handle.
// That argument is about the parent link alone. `stdio: 'ignore'` would throw away the one record that
// can say why a woken session exited without claiming the carry record; pointed at a file, the child is
// just as detached and the output survives it.
//
// **The parent session's environment is removed here, and that is why it is here rather than at each
// call site**. A detached child outlives the invocation that spawned it, so a
// loopback proxy exported into that invocation is a dead address by the time the child dials it —
// `ConnectionRefused` at the first API request, with nothing anywhere naming the cause. A second
// launcher that composed its own `SpawnOptions` would be one edit away from that failure.
//
// The `error` listener is not decoration: an unhandled `error` on a child process throws in this
// process, and an agent CLI that is not on `PATH` raises one asynchronously, after `spawn` has
// already returned. It reports rather than decides — the grace window in `run-wake.ts` is what turns a failed
// launch into a verdict, so that one detector covers a missing binary, a session that dies during boot
// and a session that runs without ever picking the run up.
// Lifted out of the call so the `spawn` fits on one line, which is where the suppression below has to
// sit: SonarQube's marker applies to the line the issue is raised on and to nothing else.
function spawn_options(
	cwd: string,
	log: number | undefined,
	environment: Readonly<Record<string, string | undefined>> = {},
	is_detached = true,
): SpawnOptions {
	const output = log ?? 'ignore'

	return {
		cwd,
		detached: is_detached,
		stdio: ['ignore', is_detached ? output : 'pipe', output],
		env: { ...process.env, ...agent_session_environment.removed_environment(), ...environment },
	}
}

function notify_spawn(
	pid: number | undefined,
	on_spawn: (pid: number) => void,
	on_error: (note: string) => void,
): void {
	if (pid === undefined) return

	try {
		on_spawn(pid)
	} catch (error) {
		on_error(`the child state could not be recorded: ${note_of(error)}`)
	}
}

// Let go of a child answered at its settling line: the copy stops before `launch_attached` closes the
// log descriptor, and neither the child nor its pipe keeps this process alive while it exits.
function released(child: ChildProcess, lines: Interface): void {
	lines.close()
	child.unref()
	if (child.stdout instanceof Socket) child.stdout.unref()
}

function settle_on(
	child: ChildProcess,
	lines: Interface | undefined,
	settles: LaunchRequest['settles'],
	resolve: (result: AttachedLaunchResult) => void,
): void {
	if (lines === undefined || settles === undefined) return

	lines.on('line', (line) => {
		if (!settles(line)) return
		released(child, lines)
		resolve({ kind: 'completed', pid: child.pid ?? 0, exit_code: SETTLED_EXIT_CODE, settled: true })
	})
}

async function attached_spawn(
	request: LaunchRequest,
	log: number | undefined,
	on_error: (note: string) => void,
	on_spawn: (pid: number) => void,
): Promise<AttachedLaunchResult> {
	return await new Promise((resolve) => {
		const environment = agent_launch_environment.build(request.profile, request.env)
		const child = spawn(
			request.argv.command,
			[...request.argv.args],
			spawn_options(request.cwd, log, environment, false),
		) // NOSONAR — shell stays false

		child.once('error', (error) => {
			on_error(note_of(error))
			resolve({ kind: 'failed', note: note_of(error) })
		})
		settle_on(child, attached_log.record(child, log, on_error), request.settles, resolve)
		child.once('close', (exit_code) => {
			resolve({ kind: 'completed', pid: child.pid ?? 0, exit_code })
		})
		launch_priority.lower(child.pid)
		notify_spawn(child.pid, on_spawn, on_error)
	})
}

function ignore_spawn(_pid: number): void {
	/* caller does not need the attached child's pid */
}

// **`tssecurity:S8705` is suppressed on the `spawn` line, and this is the reason it is allowed to be.**
// The rule's premise is a shell escape — it fires where untrusted text can become shell syntax. There
// is no shell on this path to escape from: `spawn` is handed a command and an argument **array**,
// `shell` is left at its default of false, so nothing here is ever parsed by `sh`. And every element of
// that array is a constant or an integer the caller composed, because each caller takes the text it was
// handed apart and rebuilds it rather than passing it on.
//
// **It is what is left after the flow is actually broken, not something used instead of breaking it.**
// Inspecting the string harder does not satisfy the rule; the rebuild is what severs the flow —
// **`js/redos` is absent from this file rather than suppressed, and this marker covers nothing of
// it.** What the rule still sees is the shape of a `spawn` reached from a file that was read, and that
// shape is the design: starting a process from a record is the whole of what a supervisor does.
//
// Scoped to that one line on the user's explicit instruction. No project-wide exclusion and no change
// to the Sonar configuration.
function spawned(
	request: LaunchRequest,
	log: number | undefined,
	on_error: (note: string) => void,
): LaunchResult {
	const { command, args } = request.argv
	const environment = agent_launch_environment.build(request.profile, request.env)
	const child = spawn(command, [...args], spawn_options(request.cwd, log, environment)) // NOSONAR — see above

	child.on('error', (error) => {
		on_error(note_of(error))
	})
	child.unref()
	launch_priority.lower(child.pid)

	return child.pid === undefined ? { kind: 'failed', note: NO_PID_NOTE } : launched(child.pid)
}

// **The descriptor is closed as soon as the spawn returns, and that loses nothing.** `spawn` forks and
// execs before it returns, so the child already holds its own duplicate of the descriptor by then;
// what is closed here is this process's copy. Left open it would outlive the launch in a supervisor
// that runs for hours and launches once per cut.
function prepared_request(request: LaunchRequest): LaunchRequest {
	return {
		...request,
		argv: { ...request.argv, args: codex_launch_identity.arguments_for(request) },
	}
}

function launch(input: LaunchRequest, on_error: (note: string) => void): LaunchResult {
	const request = prepared_request(input)
	if (!is_safe_argv(request.argv)) return { kind: 'failed', note: UNSAFE_NOTE }

	const log = open_log(request.log_path, on_error)

	try {
		stamped(log, request.argv, request.profile, on_error)

		return spawned(request, log, on_error)
	} catch (error) {
		return { kind: 'failed', note: note_of(error) }
	} finally {
		if (log !== undefined) closeSync(log)
	}
}

async function launch_attached(
	input: LaunchRequest,
	on_error: (note: string) => void,
	on_spawn: (pid: number) => void = ignore_spawn,
): Promise<AttachedLaunchResult> {
	const request = prepared_request(input)
	if (!is_safe_argv(request.argv)) return { kind: 'failed', note: UNSAFE_NOTE }
	const log = open_log(request.log_path, on_error)

	try {
		stamped(log, request.argv, request.profile, on_error)

		return await attached_spawn(request, log, on_error, on_spawn)
	} catch (error) {
		return { kind: 'failed', note: note_of(error) }
	} finally {
		if (log !== undefined) closeSync(log)
	}
}

const detached_launch = {
	UNSAFE_NOTE,
	ensure_log,
	is_safe_argv,
	is_safe_value,
	launch,
	launch_attached,
	log_header,
	note_of,
}

export type { AttachedLaunchResult, LaunchArgv, LaunchRequest, LaunchResult }
export { detached_launch }
