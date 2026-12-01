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
// **A wip approval is exact, an issue's is a ceiling.** The owner approved that amount, so a record any
// of whose growths differs from the measured one approves nothing, and a new accept replaces it.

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

// Writes `approval`: an issue's is raised over the one this branch already recorded
// (`metrics_ratchet.raised`), so an `--accept` or a later `--expect` never lowers a declared ceiling;
// a wip one replaces it.
function write(root: string, stem: string, approval: Approval, readings: Readings): string {
	if (stem.startsWith(WIP_OWNER_PREFIX)) return metrics_base.write_approval(root, stem, approval)

	const { base, current } = readings
	const name = metrics_base.approval_name(stem)
	const own = metrics_ratchet.own_approval(name, current.approvals, base.approvals)

	return metrics_base.write_approval(root, stem, metrics_ratchet.raised(own, approval))
}

function is_exact(text: string, measured: Readonly<Record<string, number>>): boolean {
	const growth = metrics_ratchet.parse_approval(text)?.growth ?? {}

	return Object.entries(growth).every(([name, amount]) => measured[name] === amount)
}

// The approvals this branch wrote that stand for the growth measured now.
function standing({ base, current }: Readings): ReadonlyArray<Approval> {
	const measured = metrics_ratchet.accept(base.metrics, current.metrics, '', '')?.growth ?? {}
	const approvals = [...current.approvals].filter(
		([name, text]) => !name.startsWith(WIP_OWNER_PREFIX) || is_exact(text, measured),
	)

	return metrics_ratchet.fresh_approvals(new Map(approvals), base.approvals)
}

const metrics_approval = { owner, standing, write }

export type { Readings }
export { metrics_approval }
