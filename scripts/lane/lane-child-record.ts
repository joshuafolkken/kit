import { git_common_directory } from '#scripts/git/git-common-directory'
import { durable_state } from '#scripts/josh/durable-state'
import { process_identity } from '#scripts/josh/process-identity'
import { stamp_file } from '#scripts/josh/stamp-file'
import { z } from 'zod'

// **The process `run:handoff` started for an issue, named by pid and start time**
// (joshuafolkken/kit#9269). Its prompt ends with the brief, so `process_pattern` never matches it, and
// a pattern that does (`lane-handed-child.ts`) also matches a process that only quotes the prompt —
// too wide to signal by. The record outlives the child; the start time separates a reissued pid.
//
// **A file of its own, not a lane-state field**: every lane transition rebuilds that record.

const { PREFIX } = durable_state

const child_schema = z.object({
	pid: z.number().int().positive(),
	process_start: z.string().min(1),
})

type StartRead = (pid: number) => string | undefined

// Keyed on the common git directory, so every checkout of the clone reads one record.
function record_path(issue: string): string | undefined {
	const repository = git_common_directory.repository()

	if (repository === undefined) return undefined

	return durable_state.path(PREFIX.HANDOFF_CHILD, repository, `-${issue}.json`)
}

function write(target: string, pid: number, process_start: string): boolean {
	try {
		stamp_file.replace_stamp(target, { pid, process_start })

		return true
	} catch {
		return false
	}
}

/** Record `pid` as `issue`'s handed-off child; `false` when it could not be. */
function record(issue: string, pid: number): boolean {
	const target = record_path(issue)
	const start = process_identity.read_start(pid)

	return target !== undefined && start !== undefined && write(target, pid, start)
}

function parse(text: string): z.infer<typeof child_schema> | undefined {
	try {
		return child_schema.safeParse(JSON.parse(text)).data
	} catch {
		return undefined
	}
}

/** `issue`'s recorded child, or `undefined` unless that very process is still alive. */
function live_pid(issue: string, read?: StartRead): number | undefined {
	const target = record_path(issue)
	const text = target === undefined ? undefined : stamp_file.read_stamp_text(target)
	const child = text === undefined ? undefined : parse(text)

	if (child === undefined) return undefined

	return process_identity.is_same_process(child.pid, child.process_start, read) === true
		? child.pid
		: undefined
}

const lane_child_record = { live_pid, record }

export { lane_child_record }
