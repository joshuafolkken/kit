import { git_branch } from '#scripts/git/git-branch'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { metrics_base, type Reading } from './metrics-base'
import { metrics_ratchet, type Approval } from './metrics-ratchet'

// Whose approval file a checkout writes, and which approvals stand (joshuafolkken/kit#9251).
//
// **A finished `wip/<name>` has no issue yet**, so its growth is recorded in `wip-<name>.json`, which
// the run that takes the branch in reads under the same name: a rename would change the verified tree.
// A producer's worktree is on a harness branch and `josh git:checkpoint` only points `wip/<name>` at
// its HEAD, so the name is the one `wip/` ref there. None, or more than one, names nothing.
//
// **A wip record is a ceiling, as an issue's is**: growth at or below it passes, and `--accept` raises it.

const WIP_REF_PREFIX = 'refs/heads/wip/'
const WIP_BRANCH_PREFIX = 'wip/'
const WIP_OWNER_PREFIX = 'wip-'

interface Readings {
	base: Reading
	current: Reading
}

async function wip_names_at_head(): Promise<ReadonlyArray<string>> {
	const references = await git_spawn.read([
		'for-each-ref',
		'--points-at=HEAD',
		'--format=%(refname)',
		WIP_REF_PREFIX,
	])

	return references
		.split('\n')
		.map((reference) => reference.trim().slice(WIP_REF_PREFIX.length))
		.filter((name) => name !== '')
}

async function wip_name(branch: string): Promise<string | undefined> {
	if (branch.startsWith(WIP_BRANCH_PREFIX)) return branch.slice(WIP_BRANCH_PREFIX.length)
	if (branch === (await git_command.get_default_branch())) return undefined

	const names = await wip_names_at_head()

	return names.length === 1 ? names[0] : undefined
}

// The stem of the approval file this checkout records under, or `undefined` when nothing names one.
async function owner(): Promise<string | undefined> {
	const branch = await git_command.branch()
	const issue = git_branch.issue_from_branch(branch)

	if (issue !== undefined) return String(issue)

	const name = await wip_name(branch)

	return name === undefined ? undefined : `${WIP_OWNER_PREFIX}${name}`
}

// Writes `approval` raised over the one this branch already recorded (`metrics_ratchet.raised`), so an
// `--accept` or a later `--expect` never lowers a recorded ceiling.
function write(root: string, stem: string, approval: Approval, readings: Readings): string {
	const { base, current } = readings
	const name = metrics_base.approval_name(stem)
	const own = metrics_ratchet.own_approval(name, current.approvals, base.approvals)

	return metrics_base.write_approval(root, stem, metrics_ratchet.raised(own, approval))
}

// The approvals this branch wrote; each is a ceiling on the growth measured now.
function standing({ base, current }: Readings): ReadonlyArray<Approval> {
	return metrics_ratchet.fresh_approvals(current.approvals, base.approvals)
}

const metrics_approval = { owner, standing, write }

export type { Readings }
export { metrics_approval }
