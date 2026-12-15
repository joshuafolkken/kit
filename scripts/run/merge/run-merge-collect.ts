import { backlog_drive_adopt } from '#scripts/backlog/backlog-drive-adopt'
import { backlog_drive_restore } from '#scripts/backlog/backlog-drive-restore'
import { issue_merged } from '#scripts/issue/issue-merged'
import { issue_state_cli } from '#scripts/issue/issue-state-cli'
import { session_cite } from '#scripts/issue/session-cite'
import { lane_handoff } from '#scripts/lane/lane-handoff'
import { run_carry, type CarryOwner, type RunCarry } from '#scripts/run/carry/run-carry'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_merge } from './run-merge'
import { run_merge_cli } from './run-merge-cli'

type IssueRead = Awaited<ReturnType<typeof issue_state_cli.read_issue>>

// The merges a run ends with, recorded at `run:carry --end`. `backlog:drive` collects the lanes it
// holds or adopts while it runs (`backlog-drive-adopt.ts`), so a lane that merged while no driver
// watched it never reached `run:merge`: no `merge` event, no ledger line, no merged
// count. Each lane still open on a child the run launched and never settled is read once more, and
// **only a merged one is collected** — closed by a merged pull request, or left open behind one —
// through the same `run:merge` recording a driver would have made.

interface Merge {
	// The merged pull request GitHub left the child open behind, which `run:merge` still closes it for.
	merged_pr: string | undefined
}

// A closed child merged only when a merged pull request closed it; one closed by hand is not collected.
async function closed_merge(child: string): Promise<Merge | undefined> {
	return (await issue_merged.read_merged(child)) ? { merged_pr: undefined } : undefined
}

async function open_merge(child: string, read: IssueRead): Promise<Merge | undefined> {
	const merged_pr = await run_merge_cli.read_merged_pr(child, read)

	return merged_pr === undefined ? undefined : { merged_pr }
}

// How the child merged; `undefined` when it did not, or could not be read.
async function merge_of(child: string): Promise<Merge | undefined> {
	const read = await issue_state_cli.read_issue(child)

	if (read.kind !== 'state') return undefined

	const is_closed = run_merge.classify_child(read.state) === 'merged'

	return is_closed ? await closed_merge(child) : await open_merge(child, read)
}

// A lane a detached `josh ship` still supervises is that ship's to merge.
async function collect_child(
	child: string,
	owner: CarryOwner,
	is_uncounted = false,
): Promise<void> {
	if (lane_handoff.is_ship_running(child, process.cwd())) return

	const merge = await merge_of(child)

	if (merge === undefined) return

	const ctx = { child, epic: undefined, repo: undefined, over: undefined, owner }

	await run_merge_cli.record_merged({ ...ctx, merged_pr: merge.merged_pr, is_uncounted })
}

// A `run:handoff` child is no run's child: its merge is recorded without counting it into a carry
// record (`run-handoff-collect.ts`). Its lane may already be gone — `run:tidy` closes a merged lane
// but writes no `merge` event — so it is collected by issue, not by open lane.
async function collect_handed(child: string): Promise<void> {
	await collect_child(child, {}, true)
}

// **Best-effort, one child at a time**: a close prunes the worktree list, and a child that fails to
// collect is reported and left for `run:tidy` rather than failing the `--end` that asked.
async function collect_each(
	children: ReadonlyArray<string>,
	collect: (child: string) => Promise<void>,
): Promise<void> {
	for (const child of children) {
		try {
			// eslint-disable-next-line no-await-in-loop -- a close prunes the worktree list the next one reads
			await collect(child)
		} catch (error) {
			console.error(
				`run:carry: lane ${session_cite.issue(child)} was not collected: ${String(error)}`,
			)
		}
	}
}

async function collect_owned(children: ReadonlyArray<string>, owner: CarryOwner): Promise<void> {
	await collect_each(children, async (child) => {
		await collect_child(child, owner)
	})
}

// A child settled as `human-review` waits for a person, whose merge no driver reads it again
// (joshuafolkken/kit#9757). Its merge is counted into the run's carry record as the record's owner;
// its lane may be gone, so it is collected by issue, not by open lane.
async function collect_human_merged(owner: CarryOwner): Promise<void> {
	const events = await run_event_stream_emit.current_events()

	await collect_owned(backlog_drive_restore.human_review_issues(events), owner)
}

// `--end` speaks for the run whose record it closes, so the collection counts as the record's owner.
function owner_of(carry: RunCarry): CarryOwner {
	return { pid: carry.owner_pid, start: carry.owner_start, transcript: carry.owner_transcript }
}

async function collect_carried(carry: RunCarry): Promise<void> {
	const owner = owner_of(carry)
	const lanes = await backlog_drive_adopt.active_lanes()

	await collect_owned(
		lanes.map((lane) => lane.issue),
		owner,
	)
	await collect_human_merged(owner)
}

// Asked by `--end` before it closes the record under `directory`, the common git directory; a run with
// no live record collects nothing. **It never fails the `--end` that asked**.
async function collect_merged(directory: string): Promise<void> {
	const read = run_carry.read_carry(run_carry.carry_path(directory))

	if (read.kind !== 'carried') return

	try {
		await collect_carried(read.carry)
	} catch (error) {
		console.error(`run:carry: the run's merged lanes were not collected: ${String(error)}`)
	}
}

const run_merge_collect = { collect_merged, collect_handed }

export { run_merge_collect }
