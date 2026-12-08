import { loadavg } from 'node:os'
import { epic_busy } from '#scripts/epic/epic-busy'
import { git_command } from '#scripts/git/git-command'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { lane_registry } from '#scripts/lane/lane-registry'
import { lane_report } from '#scripts/lane/lane-report'
import { run_carry, type CarryRead } from '#scripts/run/carry/run-carry'
import { run_hold, type HoldRead } from '#scripts/run/hold/run-hold'
import { run_liveness } from '#scripts/run/liveness/run-liveness'
import { run_preflight } from '#scripts/run/preflight/run-preflight'
import type { ChildObservation, LaneObservation, Observations } from './run-progress'
import { run_progress_clock } from './run-progress-clock'

// Everything `josh run:progress` reads: the last-report record that makes the clock a silence clock,
// and the observations one tick puts on the line.
//
// **Every reader here is one that already exists.** The children in flight come from
// `epic_busy.read_repository`, which is the same `in-progress` listing `epicrun` sizes its lanes
// from — a second definition of "running" would let the progress line disagree with the loop that
// printed the child. The pull request comes from `run_preflight`, the lanes from `lane_registry`, and
// the transcript sample from `run_liveness.sample_output`, whose symlink-following `statSync` is
// load-bearing; re-`stat`ing the path here would risk losing it.
//
// **The record is kept per work tree**, keyed the way `run_hold` keys its own: two lanes of one
// repository are two runs, and one lane's report must not silence the other's clock.

// The record itself — its name, its shape, and how it is read and written — lives in
// `run-progress-clock.ts`, because the trigger-delivered rule that refuses an early heartbeat reads
// the same record from inside a `PreToolUse` hook and cannot await the git call this file makes.
// What stays here is the asynchronous way of naming the work tree.
const { mark, parse_stamp, read_last_report } = run_progress_clock

const FIRST_LOAD_AVERAGE = 0

// A listing that arrived and had holders, a listing that arrived empty, and a listing that did not
// arrive. All three end in no line being printed, and they are kept apart anyway: only the middle one
// can mean "there is nothing to report", and saying so for the third would be a confident absence
// built on a read nobody completed. **The middle one is `idle` only when no run has started** — a run
// underway with no `in-progress` child yet is `observed` with an empty `children`, which is the
// heartbeat this file emits before the first label appears.
type ObservationRead =
	{ kind: 'idle' } | { kind: 'observed'; observations: Observations } | { kind: 'unreadable' }

const IDLE_READ: ObservationRead = { kind: 'idle' }
const UNREADABLE_READ: ObservationRead = { kind: 'unreadable' }

// The one place the record key is resolved: the first of the two paths git prints is this work tree's
// own git directory; the second is the common directory every work tree shares, which is exactly what
// must not be the key. Both the report clock and the liveness record key on it, so a single resolver
// is what keeps the file the watcher writes and the file `josh followup` removes the same one.
async function worktree_git_directory(): Promise<string | undefined> {
	const [git_directory] = await git_command.git_directories()

	return git_directory
}

async function stamp_target(): Promise<string> {
	return run_progress_clock.stamp_target_of(await worktree_git_directory())
}

// The ambient log's path, a sibling of the report clock — the surface `josh run:progress --path` names
// so a person can keep it open across a session cut.
async function log_target(): Promise<string> {
	return run_progress_clock.log_path_of(await stamp_target())
}

// The watcher's liveness record, resolved through the same resolver as `stamp_target`, so the file the
// watcher begins is the file `josh followup` removes at the merge.
async function live_target(): Promise<string> {
	return run_progress_clock.life_target_of(await worktree_git_directory())
}

function to_labels(issue: OpenIssueData): Array<string> {
	return (issue.labels ?? []).map((label) => label.name)
}

async function to_child(issue: OpenIssueData): Promise<ChildObservation> {
	const number = String(issue.number)
	const child = await run_preflight.read_child_state(number)

	return { issue: number, title: issue.title, labels: to_labels(issue), pr_state: child.pr_state }
}

// The issue whose run holds this work tree: a run handed off on a parked issue works here while its
// `needs-decision` is still on, so the labels alone would not count it (joshuafolkken/kit#7694).
async function held_issue(): Promise<string | undefined> {
	const worktree = await worktree_git_directory()
	if (worktree === undefined) return undefined

	const read = run_hold.read_hold(run_hold.hold_path(worktree))

	return read.kind === 'held' && !run_hold.is_stop_marked(read.hold) ? read.hold.issue : undefined
}

async function read_children(repo: string): Promise<ReadonlyArray<ChildObservation> | undefined> {
	const held = await held_issue()
	const read = await epic_busy.read_repository(
		repo,
		(issue) => epic_busy.is_holder(issue) || String(issue.number) === held,
	)

	if (read.kind === 'idle') return []
	if (read.kind !== 'busy') return undefined

	return await Promise.all(read.issues.map(async (issue) => await to_child(issue)))
}

async function read_lanes(): Promise<ReadonlyArray<LaneObservation>> {
	const lanes = await lane_registry.list_lanes()

	return lanes.map((lane) => ({ issue: lane.issue, state: lane_report.lane_state(lane) }))
}

function is_mtime(value: number | undefined): value is number {
	return value !== undefined
}

/**
 * How long ago the newest delegated unit's transcript last grew — the one field that says a run may be
 * stuck rather than merely slow.
 *
 * `undefined` when no path was given or none of them could be sampled, and the line prints `unread`
 * for it. A run started before any unit exists has nothing to name here, and inventing an age for a
 * file nobody read is the failure this command is built not to commit.
 */
function read_record_age(paths: ReadonlyArray<string>, now_ms: number): number | undefined {
	const times = paths
		.map((output_path) => run_liveness.sample_output(output_path)?.mtime_ms)
		.filter(is_mtime)

	if (times.length === 0) return undefined

	return now_ms - Math.max(...times)
}

function is_hold_present(read: HoldRead): boolean {
	return read.kind === 'held' || read.kind === 'stale'
}

function is_carry_present(read: CarryRead): boolean {
	return read.kind === 'carried'
}

function hold_present(worktree: string | undefined): boolean {
	return worktree !== undefined && is_hold_present(run_hold.read_hold(run_hold.hold_path(worktree)))
}

function carry_present(repository: string | undefined): boolean {
	if (repository === undefined) return false

	return is_carry_present(run_carry.read_carry(run_carry.carry_path(repository)))
}

// The mechanical records that say a run is underway, read from the same git directories the report
// clock is keyed on: the work tree's own for the hold, the common one for the carried budget.
async function has_run_record(): Promise<boolean> {
	const [worktree, repository] = await git_command.git_directories()

	return hold_present(worktree) || carry_present(repository)
}

/**
 * Whether a run has started in this checkout, read from a mechanical record rather than from the
 * `in-progress` label — the label is exactly what is missing in the window this bridges.
 *
 * A registered lane covers an `epicrun` / `backlogrun` parent whose child has not labelled yet — and
 * it is the one signal already read for the line, so it is asked first and short-circuits the git
 * reads. A held work tree covers a `fullrun` / `halfrun` between `run:hold` and its first label, and a
 * carried budget covers a `backlogrun` / `queue` before its first lane opens.
 */
async function has_run_started(lanes: ReadonlyArray<LaneObservation>): Promise<boolean> {
	return lanes.length > 0 || (await has_run_record())
}

interface ObservationRequest {
	now_ms: number
	output_paths: ReadonlyArray<string>
	repo: string
}

async function read_observations(request: ObservationRequest): Promise<ObservationRead> {
	const [children, lanes] = await Promise.all([read_children(request.repo), read_lanes()])

	if (children === undefined) return UNREADABLE_READ
	if (children.length === 0 && !(await has_run_started(lanes))) return IDLE_READ

	const observations: Observations = {
		repo: request.repo,
		children,
		lanes,
		load_average: loadavg()[FIRST_LOAD_AVERAGE] ?? 0,
		record_age_ms: read_record_age(request.output_paths, request.now_ms),
	}

	return { kind: 'observed', observations }
}

const run_progress_read = {
	has_run_started,
	live_target,
	log_target,
	mark,
	parse_stamp,
	read_children,
	read_last_report,
	read_lanes,
	read_observations,
	read_record_age,
	stamp_target,
}

export type { ObservationRead }
export { run_progress_read }
