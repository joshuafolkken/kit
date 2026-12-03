import path from 'node:path'
import { durable_state_root } from '#scripts/josh/durable-state-root'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_state } from '#scripts/lane/lane-state'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'

// **The lane records last seen ended, by issue, with the stamp of the file each was read from** — kept
// across processes in the lane records' own folder, so the board's start reads only the lanes not ended
// (joshuafolkken/kit#9348). The records outlive their lanes and nearly all are ended; reading and
// parsing every one held the start's saved-round check for most of a second.
//
// **A stamp is trusted only while it still names the file**: every record write renames a new file
// over the old one (`stamp_file.replace_stamp`), so any change — an older josh's included — moves the
// stamp and the record is read again. Nothing here is a source of truth: a missing, unreadable or
// foreign file reads as no stamps, which reads every record, as before.

type EndedStamps = ReadonlyMap<string, string>

const STAMPS_SUFFIX = '.json'
const stamps_schema = z.record(z.string(), z.string())

function stamps_path(directory: string): string {
	const folder = path.dirname(lane_state.state_path(directory, ''))
	const name = stamp_file.stamp_name(durable_state_root.PREFIX.LANE_ENDED, directory, STAMPS_SUFFIX)

	return path.join(folder, name)
}

/** The stamps last saved for `directory`; none where the file is missing or not stamps. */
function load(directory: string): EndedStamps {
	const raw = stamp_file.read_stamp_text(stamps_path(directory))
	const stamps = raw === undefined ? undefined : json_value.parse_with(raw, stamps_schema)

	return new Map(Object.entries(stamps ?? {}))
}

function is_same(left: EndedStamps, right: EndedStamps): boolean {
	return left.size === right.size && [...left].every(([issue, stamp]) => right.get(issue) === stamp)
}

/**
 * Save `next` where it differs from `previous`. A write that fails leaves the last file, whose stamps
 * still only skip files they name: the save is a shortcut, never a reason to fail the board's read.
 */
function save(directory: string, previous: EndedStamps, next: EndedStamps): void {
	if (is_same(previous, next)) return

	try {
		stamp_file.replace_stamp(stamps_path(directory), Object.fromEntries(next))
	} catch {
		// The next read finds the stamps it could not save ended again.
	}
}

const run_board_ended_stamps = {
	load,
	save,
	stamps_path,
}

export { run_board_ended_stamps }
export type { EndedStamps }
