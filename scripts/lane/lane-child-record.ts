import { git_common_directory } from '#scripts/git/git-common-directory'
import { durable_state } from '#scripts/josh/durable-state'
import { process_identity } from '#scripts/josh/process-identity'
import { stamp_file } from '#scripts/josh/stamp-file'
import { z } from 'zod'

// **The processes `run:handoff` started for an issue, each named by pid and start time**
// (joshuafolkken/kit#9269). Their prompt ends with the brief, so `process_pattern` never matches them,
// and a pattern that does (`lane-handed-child.ts`) also matches a process that only quotes the prompt —
// too wide to signal by. The record outlives the child; the start time separates a reissued pid.
//
// **A file of its own, not a lane-state field**: every lane transition rebuilds that record.
//
// **Every child still alive is kept**: a second hand-off of the same issue can start beside the first,
// and one left out would keep running through a pause that reported success.

const { PREFIX } = durable_state

const child_schema = z.object({
	pid: z.number().int().positive(),
	process_start: z.string().min(1),
	// The workflow keyword it runs: a `halfrun` stops where a `fullrun` merges.
	keyword: z.string().min(1),
})
const children_schema = z.array(child_schema)

type RecordedChild = z.infer<typeof child_schema>
type StartRead = (pid: number) => string | undefined

function path_in(repository: string, issue: string): string {
	return durable_state.path(PREFIX.HANDOFF_CHILD, repository, `-${issue}.json`)
}

// Keyed on the common git directory, so every checkout of the clone reads one record.
function record_path(issue: string): string | undefined {
	const repository = git_common_directory.repository()

	return repository === undefined ? undefined : path_in(repository, issue)
}

function parse(text: string): Array<RecordedChild> {
	try {
		return children_schema.safeParse(JSON.parse(text)).data ?? []
	} catch {
		return []
	}
}

function read_children(target: string): Array<RecordedChild> {
	const text = stamp_file.read_stamp_text(target)

	return text === undefined ? [] : parse(text)
}

// Only a child known to have ended is dropped, so one whose start time did not read stays recorded.
function write(target: string, child: RecordedChild): boolean {
	const kept = read_children(target).filter(
		({ pid, process_start }) =>
			pid !== child.pid && process_identity.is_same_process(pid, process_start) !== false,
	)

	try {
		stamp_file.replace_stamp(target, [...kept, child])

		return true
	} catch {
		return false
	}
}

/** Record `pid` as a child handed `issue` under `keyword`; `false` when it could not be. */
function record(issue: string, pid: number, keyword: string): boolean {
	const target = record_path(issue)
	const process_start = process_identity.read_start(pid)

	if (target === undefined || process_start === undefined) return false

	return write(target, { pid, process_start, keyword })
}

/** `issue`'s recorded children, each only while that very process is still alive. */
function live_children(issue: string, read?: StartRead): Array<RecordedChild> {
	const target = record_path(issue)

	if (target === undefined) return []

	return read_children(target).filter(
		({ pid, process_start }) => process_identity.is_same_process(pid, process_start, read) === true,
	)
}

/** The pids of `live_children`. */
function live_pids(issue: string, read?: StartRead): Array<number> {
	return live_children(issue, read).map(({ pid }) => pid)
}

/**
 * The keyword `issue` was last handed off under in `repository`'s shared git directory, alive or not:
 * the record outlives the child, so a run whose session ended still names its workflow
 * (joshuafolkken/kit#9308). `undefined` where it was never handed off.
 */
function handed_keyword(repository: string, issue: string): string | undefined {
	return read_children(path_in(repository, issue)).at(-1)?.keyword
}

const lane_child_record = { handed_keyword, live_children, live_pids, record }

export { lane_child_record }
