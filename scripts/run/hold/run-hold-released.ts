import { stamp_file } from '#scripts/josh/stamp-file'
import { error_text } from '#scripts/lib/error-message'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'

// When a work tree's hold was last released. A released hold reads the same as one never taken, so
// this is what tells a run that has not claimed its lane from one that has finished with it but whose
// process is still ending (`lane-starting.ts`, joshuafolkken/kit#9263). Kept beside the hold's own record.

const RELEASED_SUFFIX = '.released'
const released_schema = z.object({ released_ms: z.number() })

function released_path(hold_target: string): string {
	return `${hold_target}${RELEASED_SUFFIX}`
}

// A tree with no hold to release records nothing. A failed write never stops the release itself.
function record(hold_target: string, now: Date = new Date()): void {
	if (stamp_file.read_stamp_text(hold_target) === undefined) return

	try {
		stamp_file.replace_stamp(released_path(hold_target), { released_ms: now.getTime() })
	} catch (error) {
		error_text.trace_swallowed('run_hold_released.record', error)
	}
}

// `undefined` where no hold was released here, or the record does not read.
function released_ms(hold_target: string): number | undefined {
	const raw = stamp_file.read_stamp_text(released_path(hold_target))

	return raw === undefined ? undefined : json_value.parse_with(raw, released_schema)?.released_ms
}

const run_hold_released = { record, released_ms }

export { run_hold_released }
