import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_argv, type AgentArgvResult } from '#scripts/agent/agent-argv'
import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { cost_cli, type CostVerdict } from '#scripts/cost-runtime/cost-cli'
import { git_gh_issue_read } from '#scripts/gh/git-gh-issue-read'
import { git_command } from '#scripts/git/git-command'
import { git_diff_reads } from '#scripts/git/git-diff-reads'
import { PLATFORM_TEMP_ROOT } from '#scripts/josh/platform-temporary'
import { lane_dispatch_log } from '#scripts/lane/lane-dispatch-log'
import { lane_registry, type LaneInfo } from '#scripts/lane/lane-registry'
import { lane_seat_fixture } from '#scripts/lane/lane-seat-fixture'
import { review_attest } from '#scripts/review/review-attest'
import { review_record } from '#scripts/review/review-record'
import { review_record_pinned } from '#scripts/review/review-record-pinned'
import { detached_launch } from '#scripts/run/detached-launch'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_step_section } from '#scripts/run/step/run-step-section'
import { afterAll, beforeEach, vi } from 'vitest'
import { run_cut } from './run-cut'
import { run_cut_digest } from './run-cut-digest'

// What the `josh run:cut` CLI suites share: the scratch repository, the spied git and lane reads, and
// the per-test reset — so the setup-boundary suite runs on the same harness as the main suite rather
// than on a second copy of it.

// The path is reserved once per module, but the directory belongs to each suite: under `isolate: false`
// the cached module outlives the first suite's cleanup, so `install` recreates it and removes it again.
const scratch = mkdtempSync(path.resolve(PLATFORM_TEMP_ROOT, 'run-cut-cli-test-'))
const REPOSITORY = path.join(scratch, 'repository.git')

const ISSUE = '1839'
const BRANCH = '1839-lane'
const INVOCATION = 'fullrun #1839'
const DEFAULT_BRANCH = 'main'
const LANE_DIRECTORY = '/lanes/1839'
const DERIVED_LOG = path.join(scratch, 'lane-1839.log')
const LAUNCHED_PID = 4242
// The context verdicts as `CostVerdict` values. The exported tokens widen to `string` through their namespace objects, so a typed literal is what the spied
// `session_verdict` return accepts.
const CONTEXT_OVER: CostVerdict = 'over'
const CONTEXT_UNDER: CostVerdict = 'under'
const CONTEXT_UNMEASURABLE: CostVerdict = 'unmeasurable'

function target(): string {
	return run_cut.cut_path(REPOSITORY)
}

function lane(): LaneInfo {
	return {
		issue: ISSUE,
		branch: BRANCH,
		directory: LANE_DIRECTORY,
		seat: undefined,
		development_port: undefined,
		preview_port: undefined,
		output: undefined,
		is_stranded: false,
	}
}

// The mocks the cases read are created once with the module, and `install` attaches them to the real
// methods for each suite: under `isolate: false` the cached module outlives the first suite, whose
// `restoreAllMocks` detaches that suite's spies but leaves these mocks and their implementations intact.
const state = vi.fn<typeof run_cut.current_state>()
const default_branch = vi.fn<typeof git_command.get_default_branch>()
const find_open_lane = vi.fn<typeof lane_registry.find_open_lane>()
const log_path = vi.fn<typeof lane_dispatch_log.default_log_path>()
const launch = vi.fn<typeof detached_launch.launch>()

// The pre-gate cut is conditional on the current context, so the suite pins the verdict rather than
// reading the live session. `over` is the beforeEach default, so a case cuts unless it says otherwise.
const session_verdict = vi.fn<typeof cost_cli.session_verdict>()
// Pinned rather than read from the environment: a suite run by a ship reviewer carries that role, and
// would take no cut at all. A case that is the reviewer says so once, for its own call.
const is_reviewer = vi.fn<typeof agent_session_role.is_reviewer>().mockReturnValue(false)
// The stream append a cut makes is spied so the suite writes no event to the real repository; what it
// pins is that the append is made, and with the cut kind, so `run:step` advances past the boundary.
const emit = vi.fn<typeof run_event_stream_emit.emit>()
// The review round a cut must not drop is read off the repository's own attestation and ledger; no
// round is attested unless a case says so (joshuafolkken/kit#4868).
const is_attested_on = vi.fn<typeof review_attest.is_attested_on>()
const record_check = vi.fn<typeof review_record.check>()
// The digest is read off the session's real transcript; no case carries one unless it says so
// once (joshuafolkken/kit#5040).
const own_digest = vi.fn<typeof run_cut_digest.own_digest>().mockReturnValue(undefined)
// The checkout every case runs in; a case can make one read of it fail without a `vi` call of its own.
const worktree_directory = vi.fn<typeof run_cut.worktree_directory>().mockResolvedValue(REPOSITORY)
// The section a verdict is followed by is `run_step_section`'s own print; spied so `verdict()` still
// reads the token, and so a case can pin which section followed it (joshuafolkken/kit#5953).
const print_section = vi.fn<typeof run_step_section.print_once>().mockReturnValue(0)
const info = vi.fn<typeof console.info>()
// The cut before the gate starts the tree's `josh test:pinned` (joshuafolkken/kit#9165); spied so no
// case launches a real probe from the lane checkout.
const launch_at_cut = vi
	.fn<typeof review_record_pinned.launch_at_cut>()
	.mockResolvedValue(undefined)

const errors = vi.fn<typeof console.error>()

function attach_run_spies(): void {
	vi.spyOn(run_cut, 'current_state').mockImplementation(state)
	vi.spyOn(git_command, 'get_default_branch').mockImplementation(default_branch)
	vi.spyOn(lane_registry, 'find_open_lane').mockImplementation(find_open_lane)
	vi.spyOn(lane_dispatch_log, 'default_log_path').mockImplementation(log_path)
	vi.spyOn(detached_launch, 'launch').mockImplementation(launch)
	vi.spyOn(cost_cli, 'session_verdict').mockImplementation(session_verdict)
	vi.spyOn(agent_session_role, 'is_reviewer').mockImplementation(is_reviewer)
	vi.spyOn(run_event_stream_emit, 'emit').mockImplementation(emit)
	vi.spyOn(run_event_stream_emit, 'current_events').mockResolvedValue([])
	vi.spyOn(run_event_stream_emit, 'all_events').mockResolvedValue([])
}

// A clean lane branch reads its Issue body and diff for the no-diff close (joshuafolkken/kit#7821);
// no case reaches the network or the real tree for it unless it says so.
function attach_conclude_spies(): void {
	vi.spyOn(git_gh_issue_read, 'issue_get_body').mockResolvedValue(undefined)
	vi.spyOn(git_diff_reads, 'diff_main_names').mockResolvedValue('')
	vi.spyOn(git_diff_reads, 'untracked_names').mockResolvedValue('')
}

function attach_review_spies(): void {
	vi.spyOn(review_attest, 'is_attested_on').mockImplementation(is_attested_on)
	vi.spyOn(review_record, 'check').mockImplementation(record_check)
	vi.spyOn(run_cut_digest, 'own_digest').mockImplementation(own_digest)
	vi.spyOn(run_step_section, 'print_once').mockImplementation(print_section)
	vi.spyOn(console, 'info').mockImplementation(info)
	vi.spyOn(console, 'error').mockImplementation(errors)
	vi.spyOn(review_record_pinned, 'launch_at_cut').mockImplementation(launch_at_cut)
}

function verdict(): string {
	return String(info.mock.calls.at(-1)?.[0])
}

// Everything the command wrote to standard error — where it tells the run what to do beside the verdict.
function printed_errors(): string {
	return errors.mock.calls.flat().join('\n')
}

// **The relaunch starts the child at the effort of the phase it resumes into**, so
// the expected profile is resolved for that phase — the default pre-gate cut lowers the worker to the
// ship/bookkeeping effort and model (Sonnet, or `JOSH_WORKER_SHIP_MODEL`), which is the branch every relaunch
// case here takes.
async function worker_argv(
	invocation: string,
): Promise<Extract<AgentArgvResult, { kind: 'argv' }>> {
	const phase = run_cut.PRE_GATE_PHASE
	const built = await agent_argv.resume_argv(invocation, undefined, phase, {
		cwd: LANE_DIRECTORY,
		labels: async () => [],
	})
	if (built.kind === 'rejected') throw new Error(built.note)

	return built
}

// The instruction a resume into implementation requires; carried on every declared cut here, harmless
// where a pre-gate cut resumes into the gate and does not read it.
const HANDOFF = { instruction: 'go', completed: [], remaining: [], untouched: [] }
// The same instruction as a `--handoff` file, which an implementation cut is refused without.
const HANDOFF_PATH = path.join(scratch, 'handoff.json')
const WITH_HANDOFF = ['--handoff', HANDOFF_PATH]
// The same handoff carrying an attested round's unrecorded findings (joshuafolkken/kit#4868).
const FINDINGS_HANDOFF_PATH = path.join(scratch, 'handoff-findings.json')
const WITH_FINDINGS_HANDOFF = ['--handoff', FINDINGS_HANDOFF_PATH]

// A declared cut already on disk, as a fresh process would find one at its entry.
function existing_cut(phase: string = run_cut.PRE_GATE_PHASE): void {
	run_cut.begin_cut(target(), { issue: ISSUE, branch: BRANCH, phase, handoff: HANDOFF })
}

function write_handoffs(): void {
	mkdirSync(scratch, { recursive: true })
	writeFileSync(HANDOFF_PATH, JSON.stringify(HANDOFF))
	writeFileSync(
		FINDINGS_HANDOFF_PATH,
		JSON.stringify({ ...HANDOFF, findings: ['code:medium:scripts/a.ts — a finding'] }),
	)
}

function reset_review(): void {
	is_attested_on.mockReturnValue(false)
	record_check.mockResolvedValue({ status: 'not-required' })
}

// Registers the suite's hooks and spies, and (re)creates the scratch directory, from each suite's top
// level. The scratch path and the mocks the cases read are created when this module is imported.
function install(): void {
	// The CLI version probe is the diagnostics' own test; here it would depend on the machine's CLI.
	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
	attach_run_spies()
	attach_conclude_spies()
	attach_review_spies()
	write_handoffs()

	beforeEach(() => {
		vi.clearAllMocks()
		run_cut.end_cut(target())
		vi.spyOn(run_cut, 'worktree_directory').mockImplementation(worktree_directory)
		state.mockResolvedValue({ branch: BRANCH, is_dirty: true, is_held: true })
		default_branch.mockResolvedValue(DEFAULT_BRANCH)
		find_open_lane.mockResolvedValue(lane())
		log_path.mockReturnValue(DERIVED_LOG)
		launch.mockReturnValue({ kind: 'launched', pid: LAUNCHED_PID })
		session_verdict.mockReturnValue(CONTEXT_OVER)
		emit.mockResolvedValue(undefined)
	})

	beforeEach(lane_seat_fixture.mock_start)

	// No case got the split notice unless it says so.
	beforeEach(reset_review)

	afterAll(() => {
		vi.restoreAllMocks()
		rmSync(scratch, { recursive: true, force: true })
	})
}

const run_cut_cli_fixture = {
	install,
	ISSUE,
	BRANCH,
	INVOCATION,
	DEFAULT_BRANCH,
	REPOSITORY,
	LANE_DIRECTORY,
	DERIVED_LOG,
	CONTEXT_OVER,
	CONTEXT_UNDER,
	CONTEXT_UNMEASURABLE,
	target,
	lane,
	state,
	find_open_lane,
	is_reviewer,
	launch,
	launch_at_cut,
	session_verdict,
	is_attested_on,
	record_check,
	own_digest,
	worktree_directory,
	print_section,
	emit,
	verdict,
	printed_errors,
	worker_argv,
	WITH_HANDOFF,
	WITH_FINDINGS_HANDOFF,
	existing_cut,
}

export { run_cut_cli_fixture }
