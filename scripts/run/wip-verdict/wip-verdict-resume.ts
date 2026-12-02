// joshuafolkken/kit#9302: a wip branch's recorded verdict as the point a later review resumes from. A
// change added to a tree whose gate and review passed is reviewed from that tree on, not as a whole
// again. The brief compares the record's base with its own and reads the whole change when they differ.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { git_common_directory } from '#scripts/git/git-common-directory'
import type { FileMapStamp } from '#scripts/josh/file-map-stamp'
import { atomic_write } from '#scripts/lib/atomic-write'
import { wip_verdict_here } from './wip-verdict-here'
import { wip_verdict_record, type VerdictRecord } from './wip-verdict-record'

// A lane that took a wip branch in is checked out as its own branch (`<N>-lane`), while every record
// names the wip branch: the entry carry leaves the lane -> wip pointer here, in the shared git directory.
const TAKEN_DIRECTORY = path.join('josh', 'wip-taken')

function pointer_of(branch: string, common: string): string {
	return path.join(common, TAKEN_DIRECTORY, encodeURIComponent(branch))
}

// Best effort: without the pointer the lane's brief reads the whole change, as before.
function remember(lane: string, wip: string, common = git_common_directory.repository()): void {
	if (common === undefined) return

	try {
		atomic_write.replace_file(pointer_of(lane, common), wip)
	} catch {
		// The brief falls back to the whole change.
	}
}

function taken(branch: string, common: string | undefined): string {
	if (common === undefined) return branch

	try {
		return readFileSync(pointer_of(branch, common), 'utf8')
	} catch {
		return branch
	}
}

function point_of(record: VerdictRecord | undefined): FileMapStamp | undefined {
	if (record?.files === undefined || record.base === undefined) return undefined

	const open = wip_verdict_here.open_finding(record.review.findings)

	if (open !== undefined) return undefined

	return { taken_at: record.created_at, files: record.files, base: record.base }
}

// `undefined` — the whole change is read — without a record of this branch (or the wip branch it took
// in) that names its file map, or with one whose review left a finding open.
function resume_point(
	branch: string,
	common = git_common_directory.repository(),
): FileMapStamp | undefined {
	return point_of(wip_verdict_record.latest_for(taken(branch, common), common))
}

const wip_verdict_resume = { remember, resume_point }

export { wip_verdict_resume }
