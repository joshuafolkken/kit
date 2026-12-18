import path from 'node:path'

// `josh tree:sweep`'s judgment, apart from git (joshuafolkken/kit#9367). A producer started with
// `isolation: "worktree"` leaves one tree under `.claude/worktrees/agent-*` and one `worktree-agent-*`
// branch per checkpoint, and nothing removed them. Only what loses no work is swept: a tree whose last
// git write (index) is older than a day and whose commits are in the default branch or on a `wip/`
// branch, the merged branch's own trees, and a registration whose directory is gone.
// Uncommitted work and a commit kept nowhere else stay for a person; lanes, tool trees and trees a user
// made are outside `.claude/worktrees/agent-*` and never read as candidates.

type SweepAction = 'remove' | 'prune' | 'keep'

// One block of `git worktree list --porcelain`. `lock` is the lock reason, `''` for a lock without one,
// `undefined` when the tree is not locked.
interface Registration {
	path: string
	head: string | undefined
	branch: string | undefined
	lock: string | undefined
}

interface TreeFacts {
	registration: Registration
	is_agent: boolean
	// The tree holds the sweep's own working directory: removing it leaves every later git spawn
	// without a directory to start in.
	is_current: boolean
	exists: boolean
	is_dirty: boolean
	is_in_main: boolean
	// Last git write (index) within the last day and not brought in by the merge being swept: it may be a live
	// producer — one started on main's tip is clean, unlocked and in main at once.
	is_recent: boolean
	wip_branches: ReadonlyArray<string>
}

interface Verdict {
	action: SweepAction
	reason: string
}

const AGENT_PREFIX = 'agent-'
const AGENT_BRANCH_PREFIX = 'refs/heads/worktree-agent-'
// The reason `git worktree add --lock` holds while it builds the tree; a directory gone under it is an
// add that was cut off, not a running agent.
const INITIALIZING_LOCK = 'initializing'
const BLOCK_SEPARATOR = '\n\n'
const LINE_SEPARATOR = '\n'
const WORKTREE_PREFIX = 'worktree '
const HEAD_PREFIX = 'HEAD '
const BRANCH_PREFIX = 'branch '
const LOCKED_LINE = 'locked'
const COLUMN_WIDTH = 6

function line_value(lines: ReadonlyArray<string>, prefix: string): string | undefined {
	return lines.find((line) => line.startsWith(prefix))?.slice(prefix.length)
}

function lock_of(lines: ReadonlyArray<string>): string | undefined {
	const line = lines.find((entry) => entry === LOCKED_LINE || entry.startsWith(`${LOCKED_LINE} `))

	return line?.slice(LOCKED_LINE.length).trim()
}

function to_registration(block: string): Registration | undefined {
	const lines = block.split(LINE_SEPARATOR)
	const tree = line_value(lines, WORKTREE_PREFIX)

	if (tree === undefined) return undefined

	return {
		path: tree,
		head: line_value(lines, HEAD_PREFIX),
		branch: line_value(lines, BRANCH_PREFIX),
		lock: lock_of(lines),
	}
}

function parse(porcelain: string): Array<Registration> {
	return porcelain
		.split(BLOCK_SEPARATOR)
		.map((block) => to_registration(block.trim()))
		.filter((registration) => registration !== undefined)
}

// A direct child of `<main>/.claude/worktrees` named `agent-*` — the only trees this command sweeps.
function is_agent(tree: string, agent_root: string): boolean {
	return path.dirname(tree) === agent_root && path.basename(tree).startsWith(AGENT_PREFIX)
}

// A locked tree belongs to a running agent, unless the lock is an interrupted add's and the directory
// it was building is gone.
function is_held(facts: TreeFacts): boolean {
	const { lock } = facts.registration

	if (lock === undefined) return false

	return facts.exists || lock !== INITIALIZING_LOCK
}

// Whether `directory` is `tree` or inside it; both are real paths. A sibling sharing a prefix
// (`agent-1` and `agent-10`) is not inside.
function contains(tree: string, directory: string): boolean {
	const relative = path.relative(tree, directory)

	const is_outside = relative === '..' || relative.startsWith(`..${path.sep}`)

	return !is_outside && !path.isAbsolute(relative)
}

function lock_reason(registration: Registration): string {
	return `locked (${registration.lock ?? ''})`
}

function guard_verdict(facts: TreeFacts): Verdict | undefined {
	if (!facts.is_agent) return { action: 'keep', reason: 'outside .claude/worktrees/agent-*' }
	if (facts.is_current) return { action: 'keep', reason: 'contains the current directory' }
	if (is_held(facts)) return { action: 'keep', reason: lock_reason(facts.registration) }
	if (!facts.exists) return { action: 'prune', reason: 'directory gone' }

	return undefined
}

function content_verdict(facts: TreeFacts): Verdict {
	if (facts.is_dirty) return { action: 'keep', reason: 'uncommitted changes' }
	if (facts.is_recent) return { action: 'keep', reason: 'used within the last day' }
	if (facts.is_in_main) return { action: 'remove', reason: 'HEAD is in the default branch' }

	const [wip] = facts.wip_branches

	if (wip !== undefined) return { action: 'remove', reason: `HEAD is kept on ${wip}` }

	return { action: 'keep', reason: 'HEAD is on no wip/ branch and not in the default branch' }
}

function classify(facts: TreeFacts): Verdict {
	return guard_verdict(facts) ?? content_verdict(facts)
}

// The `worktree-agent-*` branch a removed tree had checked out, deleted with it. Any other branch —
// `wip/` above all — is left alone. The full ref lets the deletion name the HEAD it read as the
// expected old value.
function agent_reference(registration: Registration): string | undefined {
	const { branch } = registration

	return branch?.startsWith(AGENT_BRANCH_PREFIX) === true ? branch : undefined
}

function count(verdicts: ReadonlyArray<Verdict>, action: SweepAction): number {
	return verdicts.filter((verdict) => verdict.action === action).length
}

function summary(verdicts: ReadonlyArray<Verdict>, outside: number, is_applied: boolean): string {
	const mode = is_applied ? 'applied' : 'dry run — pass --apply to remove and prune'
	const counts = (['remove', 'prune', 'keep'] as const).map(
		(action) => `${action}: ${String(count(verdicts, action))}`,
	)

	return `tree:sweep — ${counts.join(' · ')} · outside: ${String(outside)} · ${mode}`
}

function format_row(tree: string, verdict: Verdict): string {
	return `${verdict.action.padEnd(COLUMN_WIDTH)}  ${path.basename(tree)}  ${verdict.reason}`
}

const tree_sweep = {
	agent_reference,
	classify,
	contains,
	format_row,
	is_agent,
	parse,
	summary,
}

export { tree_sweep }
export type { Registration, TreeFacts, Verdict, SweepAction }
