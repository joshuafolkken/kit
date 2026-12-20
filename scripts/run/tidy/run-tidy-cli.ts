import { backlog_drive_restore } from '#scripts/backlog/backlog-drive-restore'
import { issue_merged } from '#scripts/issue/issue-merged'
import { lane_ledger_archive } from '#scripts/lane/lane-ledger-archive'
import { lane_ledger_archive_trim } from '#scripts/lane/lane-ledger-archive-trim'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_ship_lap } from '#scripts/run/ship/run-ship-lap'
import { tree_sweep_repo } from '#scripts/run/tree-sweep-repo'
import { run_tidy } from './run-tidy'
import { run_tidy_lanes, type IsMerged } from './run-tidy-lanes'
import { run_tidy_stashes } from './run-tidy-stashes'

// `josh run:tidy` — sweep what merged work left behind at a run's start: the lanes still holding a
// seat after their issue merged, and the stashes whose issues are all merged — then rotate the lane
// ledger's records past the retention into its archive, and drop the archive's old non-merge records.
//
// `run:hold` calls `sweep` once a claim succeeds, so every `fullrun` / `halfrun` start runs it; a
// `backlogrun` runs the command itself in its once-per-repository preparation, beside `lane:prune`.
// **The sweep never fails the run that called it**: the report goes to standard error, where
// `run:hold`'s one-token standard output is not disturbed, and a failed read is a note, not an exit.
// A lane the running `backlogrun` still has in flight is left to its `run:merge`.

const FAILURE_NOTE = 'run:tidy could not finish; merged lanes and stashes may remain:'
const ROTATE_FAILURE_NOTE = 'run:tidy could not rotate the lane ledger:'
const TRIM_FAILURE_NOTE = 'run:tidy could not trim the lane ledger archive:'
const TREE_FAILURE_NOTE = 'run:tidy could not sweep the agent work trees:'

// One read per issue across both halves — a lane and its stash usually name the same one.
function memoized(read: IsMerged): IsMerged {
	const answers = new Map<string, Promise<boolean>>()

	return async function read_once(issue: string): Promise<boolean> {
		const cached = answers.get(issue) ?? read(issue)

		answers.set(issue, cached)

		return await cached
	}
}

async function sweep_residue(): Promise<void> {
	try {
		const is_merged = memoized(issue_merged.read_merged)
		const in_flight = backlog_drive_restore.active_issues(
			await run_event_stream_emit.current_events(),
		)
		const lanes = await run_tidy_lanes.tidy_lanes(is_merged, in_flight)
		const stashes = await run_tidy_stashes.tidy_stashes(is_merged)
		const report = run_tidy.format_report([...lanes, ...stashes])

		if (report !== undefined) console.error(report)
	} catch (error) {
		console.error(FAILURE_NOTE, error)
	}
}

async function noted(work: () => Promise<number>, note: string): Promise<void> {
	try {
		await work()
	} catch (error) {
		console.error(note, error)
	}
}

// The lane ledger's old records moved to its archive (joshuafolkken/kit#7038), then the archive's
// old non-merge records dropped (joshuafolkken/kit#9358); a failed rotation still trims.
// Claude Code removes a clean agent work tree when its subagent ends, but not one whose session was
// cut off first, and no hook runs then either; `tree:sweep --apply` reclaims those — clean, in the
// default branch, untouched for a day — and reports the ones it keeps (joshuafolkken/kit#10019).
async function sweep_agent_trees(): Promise<number> {
	return await tree_sweep_repo.sweep(true)
}

async function sweep_all(): Promise<void> {
	await sweep_residue()
	await noted(lane_ledger_archive.rotate_target, ROTATE_FAILURE_NOTE)
	await noted(lane_ledger_archive_trim.trim_target, TRIM_FAILURE_NOTE)
	await noted(sweep_agent_trees, TREE_FAILURE_NOTE)
}

async function sweep(): Promise<void> {
	await run_ship_lap.timed('sweep', sweep_all)
}

const run_tidy_cli = { sweep }

export { run_tidy_cli }
