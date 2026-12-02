// joshuafolkken/kit#9302: a wip branch's recorded verdict as the point a later review resumes from. A
// change added to a tree whose gate and review passed is reviewed from that tree on, not as a whole
// again. The brief compares the record's base with its own and reads the whole change when they differ.

import type { FileMapStamp } from '#scripts/josh/file-map-stamp'
import { wip_verdict_here } from './wip-verdict-here'
import { wip_verdict_record } from './wip-verdict-record'

// `undefined` — the whole change is read — without a record of this branch that names its file map, or
// with one whose review left a finding open.
function resume_point(branch: string, common?: string): FileMapStamp | undefined {
	const record = wip_verdict_record.latest_for(branch, common)

	if (record?.files === undefined || record.base === undefined) return undefined

	const open = wip_verdict_here.open_finding(record.review.findings)

	if (open !== undefined) return undefined

	return { taken_at: record.created_at, files: record.files, base: record.base }
}

const wip_verdict_resume = { resume_point }

export { wip_verdict_resume }
