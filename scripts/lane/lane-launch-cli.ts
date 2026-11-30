import { issue_cite } from '#scripts/issue/issue-cite'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { josh_command, type JoshResult } from '#scripts/josh/josh-run'
import { lane_registry, type LaneInfo } from '#scripts/lane/lane-registry'
import { lane_vacant } from '#scripts/lane/lane-vacant'
import { cli_flags } from '#scripts/lib/cli-flags'
import { INSTALL_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { run_event_setup } from '#scripts/run/event/run-event-setup'
import { run_startup } from '#scripts/run/startup/run-startup'
import { execa } from 'execa'
import { lane_dispatch_dependency } from './lane-dispatch-dependency'
import { lane_handed_child } from './lane-handed-child'
import { lane_launch_admission } from './lane-launch-admission'
import { lane_launch_pending } from './lane-launch-pending'

// `josh lane:launch <issue> [--stash <message>]` — one composite command for a `backlogrun` lane-start
// event. Opening one lane was four to six turns of the parent: `lane:open`,
// then — only the first lane, and only when `josh latest` had stashed — `stash:pop` and a re-install,
// then `lane:dispatch`. This collapses them into one call that returns the child's pid, or a refusal,
// the same shape `lane:dispatch` alone has.
//
// **It is a thin layer over the existing commands**, shelling out to each so their guards, refusals
// and messages are reused rather than cloned — `lane:open`'s cut-session guard and its `full` /
// `already-open` refusals, `stash:pop`'s message-matched pop, `lane:dispatch`'s in-progress claim and
// warning. Their explanations stream through to stderr; the child's pid is the one thing on stdout.
// A lane a park kept is the one `already-open` it steps past — `lane_directory` below.

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const should_forward_stderr = true
const PNPM = 'pnpm'

const USAGE = 'Usage: josh lane:launch <issue-number> [--stash <message>]'

const OPTIONS = { stash: { type: 'string' } } as const

const PREPARED: JoshResult = { code: SUCCESS_EXIT_CODE, out: '' }

// The stash message is present only for the first lane — the caller passes `--stash` there and nowhere
// else, so "only the first lane pops and re-installs" is preserved by which invocation carries it.
interface LaunchContext {
	issue: string
	stash: string | undefined
}

function read_context(argv: ReadonlyArray<string>): LaunchContext | undefined {
	const parsed = cli_flags.arguments_of(argv, OPTIONS)

	if (parsed === undefined) return undefined

	const [issue, ...rest] = parsed.positionals

	if (
		issue === undefined ||
		rest.length > 0 ||
		!issue_number_shape.ISSUE_NUMBER_PATTERN.test(issue)
	) {
		return undefined
	}

	return { issue, stash: parsed.values.stash }
}

// Where the chain ended. `unopened` is a `lane:open` refusal — no lane was taken; `failed` is a step
// after it, which leaves the opened lane holding a seat, so a caller cannot read the two alike. Either
// carries the failing step's own explanation as `detail`, when it said one.
type Refusal = { kind: 'unopened'; detail?: string } | { kind: 'failed'; detail?: string }

type LaunchOutcome = Refusal | { kind: 'launched'; pid: string } | { kind: 'waiting' }

// The step's stderr, or its stdout when stderr is empty; nothing when it said neither.
function failure_detail(result: JoshResult): string | undefined {
	const detail = (result.err ?? '').trim() || result.out.trim()

	return detail === '' ? undefined : detail
}

function refused(kind: Refusal['kind'], result: JoshResult): Refusal {
	const detail = failure_detail(result)

	return detail === undefined ? { kind } : { kind, detail }
}

// The pop brought in the `pnpm-lock.yaml` `josh latest` rewrote, so this one lane installs a second
// time against it. Output is captured and surfaced only on failure, so the composite's stdout stays
// the child's pid alone.
async function install(directory: string): Promise<JoshResult> {
	const result = await execa(PNPM, ['--dir', directory, 'install', '--frozen-lockfile'], {
		reject: false,
		timeout: INSTALL_TIMEOUT_MS,
	})
	const installed = {
		code: result.exitCode ?? FAILURE_EXIT_CODE,
		out: result.stdout,
		err: result.stderr,
	}

	if (installed.code !== SUCCESS_EXIT_CODE) console.error(failure_detail(installed) ?? '')

	return installed
}

// The first lane pops the shared stash and re-installs against the lock it brought in; a pop that
// refused (`no-match` / `ambiguous`) stops the lane rather than dispatching onto an unprepared tree.
// A caller without `--stash` skips both, which is every lane after the first. The re-install is a
// stage of its own on the run's stream, as the install `lane:open` ran was.
async function prepare(context: LaunchContext, directory: string): Promise<JoshResult> {
	const { issue, stash } = context

	if (stash === undefined) return PREPARED

	const popped = await josh_command.josh_run(['stash:pop', stash, '--dir', directory], {
		should_forward_stderr,
	})

	if (popped.code !== SUCCESS_EXIT_CODE) return popped

	await run_event_setup.emit(run_event_setup.installing(issue))

	return await run_startup.phase('dependency reinstall', async () => await install(directory), {
		edge_of: (value) => (value.code === SUCCESS_EXIT_CODE ? 'done' : 'failed'),
	})
}

async function close_if_vacant(lane: LaneInfo | undefined): Promise<void> {
	if (lane === undefined || !(await lane_vacant.is_vacant(lane))) return

	await josh_command.josh_run(['lane:close', lane.issue], { should_forward_stderr })
}

// **A lane a park kept open is resumed, not reopened**. A child parked before
// its commit leaves its uncommitted work in its lane, and `lane:open` refuses that lane as
// `already-open` — so the released child is dispatched into the kept tree instead. **Only a lane a
// child was already dispatched into counts as kept**: `lane:dispatch` records the child's output in the
// lane's `.env`, and a lane whose install failed never got that far, so it still goes through
// `lane:open` and its refusal. So does a stranded lane, whose `.env` is gone with its tree.
//
// **A lane no child was dispatched into and that holds nothing is closed and opened afresh**
// — a run cut between the open and the dispatch leaves one. It is reopened
// rather than reused because nothing recorded whether its install finished. A lane with work or a live
// process in it still meets `lane:open`'s refusal.
//
// **An issue whose handed-off child is alive waits, before any lane is closed, opened or reused**
// (joshuafolkken/kit#9230).
async function lane_directory(issue: string): Promise<JoshResult> {
	const reason = await lane_handed_child.refusal(issue)

	if (reason !== undefined) {
		console.error(`${issue_cite.plain_for('program', issue)} waits: ${reason}`)

		return { code: lane_dispatch_dependency.WAIT_EXIT_CODE, out: '' }
	}

	const kept = await lane_registry.find_open_lane(issue)

	if (kept?.output !== undefined) return { code: SUCCESS_EXIT_CODE, out: kept.directory }

	await close_if_vacant(kept)

	return await josh_command.josh_run(['lane:open', issue], { should_forward_stderr })
}

// The wait code is a dependency wait or a cut-session refusal: neither is a failed launch.
function wait_edge(value: JoshResult): 'done' | 'failed' | 'waiting' {
	if (value.code === lane_dispatch_dependency.WAIT_EXIT_CODE) return 'waiting'

	return value.code === SUCCESS_EXIT_CODE ? 'done' : 'failed'
}

async function dispatch(context: LaunchContext): Promise<LaunchOutcome> {
	await run_event_setup.emit(run_event_setup.dispatching(context.issue))

	const dispatched = await run_startup.phase(
		'worker dispatch',
		async () =>
			await josh_command.josh_run(['lane:dispatch', context.issue], { should_forward_stderr }),
		{ edge_of: wait_edge },
	)

	if (dispatched.code === lane_dispatch_dependency.WAIT_EXIT_CODE) {
		await close_if_vacant(await lane_registry.find_open_lane(context.issue))

		return { kind: 'waiting' }
	}

	if (dispatched.code !== SUCCESS_EXIT_CODE) return refused('failed', dispatched)

	return { kind: 'launched', pid: dispatched.out }
}

// The CLI and driver share this chain, including retryable dependency and cut-session refusals.
async function launch_admitted(context: LaunchContext): Promise<LaunchOutcome> {
	const opened = await run_startup.phase(
		'lane creation',
		async () => await lane_directory(context.issue),
		{ edge_of: wait_edge },
	)
	if (opened.code === lane_dispatch_dependency.WAIT_EXIT_CODE) return { kind: 'waiting' }
	if (opened.code !== SUCCESS_EXIT_CODE) return refused('unopened', opened)
	const prepared = await prepare(context, opened.out)
	if (prepared.code !== SUCCESS_EXIT_CODE) return refused('failed', prepared)

	return await dispatch(context)
}

async function launch_lane(context: LaunchContext): Promise<LaunchOutcome> {
	return await lane_launch_admission.launch(context, launch_admitted)
}

async function launch_ready_lane(context: LaunchContext): Promise<LaunchOutcome> {
	return await lane_launch_pending.launch(context, launch_admitted)
}

async function launch(context: LaunchContext): Promise<number> {
	const outcome = await launch_lane(context)

	if (outcome.kind !== 'launched') return FAILURE_EXIT_CODE

	console.info(outcome.pid)

	return SUCCESS_EXIT_CODE
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const context = read_context(argv)

	if (context === undefined) {
		console.error(USAGE)

		return FAILURE_EXIT_CODE
	}

	return await launch(context)
}

const lane_launch_cli = {
	keep_pending: lane_launch_pending.keep,
	launch_lane,
	launch_ready_lane,
	read_context,
	run,
}

export type { LaunchContext, LaunchOutcome }
export { lane_launch_cli }
