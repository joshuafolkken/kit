import path from 'node:path'
import { JOSH_TMP_DIRECTORY } from './josh-temporary-directory'

// What a run is told to write and then reads back: the ship body draft the run fills in before
// `josh ship`, and the scratch directory its probes and handoffs live in. Neither is the Issue's
// subject code, so the investigation count and the implementation-phase cut both leave them out —
// one definition here, so the two rules cannot drift apart (joshuafolkken/kit#9534). Import-light on
// purpose: it runs in a hook on every tool call, and the draft's writer reads its spelling from here.

const DRAFT_PREFIX = 'josh-ship-body-'
const DRAFT_SUFFIX = '.md'
const GIT_SEGMENT = '.git'

// The draft sits in the work tree's own git directory, so a `.git` segment is required: a repository
// file that happens to share the name stays subject code.
function is_ship_body_draft(absolute: string): boolean {
	const name = path.basename(absolute)

	return (
		name.startsWith(DRAFT_PREFIX) &&
		name.endsWith(DRAFT_SUFFIX) &&
		absolute.split(path.sep).includes(GIT_SEGMENT)
	)
}

function is_in_scratch(absolute: string, root: string): boolean {
	const relative = path.relative(path.join(root, JOSH_TMP_DIRECTORY), absolute)

	return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

// `target` may be relative to `root`, the call's own checkout.
function is_run_scratch(target: string, root: string = process.cwd()): boolean {
	const absolute = path.resolve(root, target)

	return is_ship_body_draft(absolute) || is_in_scratch(absolute, root)
}

const run_scratch_path = { DRAFT_PREFIX, DRAFT_SUFFIX, is_run_scratch }

export { run_scratch_path }
