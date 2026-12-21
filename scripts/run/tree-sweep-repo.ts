import { existsSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { git_directory } from '#scripts/discovery/git-directory'
import { PORCELAIN_FLAG } from '#scripts/git/constants'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { git_worktree } from '#scripts/git/git-worktree'
import { bounded_pool } from '#scripts/lib/bounded-pool'
import { error_text } from '#scripts/lib/error-message'
import { tree_sweep, type Registration, type TreeFacts, type Verdict } from './tree-sweep'

// `josh tree:sweep`'s git side (joshuafolkken/kit#9367): reads the producer work trees under
// `.claude/worktrees/agent-*`, has `tree-sweep.ts` judge each, and when applied removes and prunes
// them. Apart from the `tree-sweep-cli.ts` entry so the post-merge cleanup can import it: an entry
// with a main guard is imported by no other module (joshuafolkken/kit#4186). The removal passes no
// `--force`, so git refuses a tree that gained work after it was read, and a `wip/` branch is never
// deleted.

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const LINE_SEPARATOR = '\n'
const WIP_REFS = 'refs/heads/wip/'
const FOR_EACH_REF = 'for-each-ref'
const AGENT_REFS = 'refs/heads/worktree-agent-*'
const ORIGIN_PREFIX = 'refs/remotes/origin/'
// Keeps git status from writing its refreshed stat cache back to the index of a tree it only reads.
const NO_OPTIONAL_LOCKS_FLAG = '--no-optional-locks'
// Trees read at once: each runs four git reads, and hundreds at once outlast git_spawn's timeout.
const READ_CONCURRENCY = 4
// A tree whose last git write (index) is younger than this may be a live producer and is kept: one day.
const RECENT_AGE_MS = 86_400_000

interface Entry {
	registration: Registration
	is_agent: boolean
	verdict: Verdict
}

async function agent_root(): Promise<string> {
	const [, common = ''] = await git_command.git_directories()

	return path.join(path.dirname(common), '.claude', 'worktrees')
}

// A non-zero exit is "not an ancestor" and also "no such ref" — both leave the tree unswept.
async function is_ancestor(head: string, reference: string): Promise<boolean> {
	try {
		await git_spawn.read(['merge-base', '--is-ancestor', head, reference])

		return true
	} catch {
		return false
	}
}

// The local default branch and its remote-tracking ref: merges land on the remote, which the local
// branch may trail.
async function is_in_main(head: string, default_branch: string): Promise<boolean> {
	const references = [default_branch, `${ORIGIN_PREFIX}${default_branch}`]
	const answers = await Promise.all(
		references.map(async (reference) => await is_ancestor(head, reference)),
	)

	return answers.includes(true)
}

async function wip_branches(head: string): Promise<Array<string>> {
	const output = await git_spawn.read([
		FOR_EACH_REF,
		'--contains',
		head,
		'--format=%(refname:short)',
		WIP_REFS,
	])

	return output.split(LINE_SEPARATOR).filter((line) => line !== '')
}

// A status that cannot be read is taken as dirty, so the tree is kept.
async function is_dirty(directory: string): Promise<boolean> {
	try {
		const args = ['-C', directory, NO_OPTIONAL_LOCKS_FLAG, 'status', PORCELAIN_FLAG]

		return (await git_spawn.read(args)) !== ''
	} catch {
		return true
	}
}

// What every tree is read against: the agent root, the default branch, this process's working
// directory as a real path, the commits the merge being swept brought in and the time of the read.
interface Context {
	root: string
	default_branch: string
	cwd: string
	merged: ReadonlySet<string>
	now: number
}

// A directory removed by another process mid-sweep holds nothing.
function holds_cwd(directory: string, cwd: string): boolean {
	try {
		return tree_sweep.contains(realpathSync(directory), cwd)
	} catch {
		return false
	}
}

// Last git write (index) within the bound and not a commit of the merge being swept. The tree's own
// gitdir `index` is rewritten by every checkout, add and commit, while the sweep's reads pass
// `--no-optional-locks`; the `.git` file only dates creation. One that cannot be read counts as
// recent, so the tree is kept.
function is_recent(registration: Registration, context: Context): boolean {
	if (context.merged.has(registration.head ?? '')) return false

	const gitdir = git_directory.own_git_directory(registration.path)

	if (gitdir === undefined) return true

	try {
		const last_used = statSync(path.join(gitdir, 'index')).mtimeMs

		return context.now - last_used < RECENT_AGE_MS
	} catch {
		return true
	}
}

async function read_facts(registration: Registration, context: Context): Promise<TreeFacts> {
	const is_agent = tree_sweep.is_agent(registration.path, context.root)
	const has_directory = existsSync(registration.path)
	const is_current = holds_cwd(registration.path, context.cwd)
	const is_tree_recent = is_recent(registration, context)
	const flags = { is_current, is_dirty: false, is_in_main: false, is_recent: is_tree_recent }
	const base = { registration, is_agent, exists: has_directory, ...flags }
	const { head } = registration

	if (!is_agent || !has_directory || head === undefined) return { ...base, wip_branches: [] }

	const [is_tree_dirty, is_head_in_main, wip] = await Promise.all([
		is_dirty(registration.path),
		is_in_main(head, context.default_branch),
		wip_branches(head),
	])

	return { ...base, is_dirty: is_tree_dirty, is_in_main: is_head_in_main, wip_branches: wip }
}

function lines_of(output: string): Array<string> {
	return output.split(LINE_SEPARATOR).filter((line) => line !== '')
}

// The commits the merge of `tip` brought into `target`: those `tip` holds and the target commit that
// merge left from does not. That merge is the oldest commit on target's first-parent chain holding
// `tip`, so a later merge does not move it. A tree on a branch not yet merged is outside; a `tip` target
// lacks, or took in by fast-forward, brings in none.
async function merged_commits(tip: string, target: string): Promise<Set<string>> {
	const chain = ['rev-list', '--first-parent', '--ancestry-path', '--reverse', `${tip}..${target}`]
	const [merge] = lines_of(await git_spawn.read(chain))

	if (merge === undefined) return new Set()

	return new Set(lines_of(await git_spawn.read(['rev-list', tip, `^${merge}^1`])))
}

// The trees whose HEAD is in `scope` or already in the default branch; `undefined` keeps them all.
function within(
	facts: ReadonlyArray<TreeFacts>,
	scope: ReadonlySet<string> | undefined,
): Array<TreeFacts> {
	if (scope === undefined) return [...facts]

	return facts.filter((fact) => fact.is_in_main || scope.has(fact.registration.head ?? ''))
}

async function read_entries(scope: ReadonlySet<string> | undefined): Promise<Array<Entry>> {
	const [porcelain, root, default_branch] = await Promise.all([
		git_worktree.worktree_list(),
		agent_root(),
		git_command.get_default_branch(),
	])
	const cwd = realpathSync(process.cwd())
	const context = { root, default_branch, cwd, merged: scope ?? new Set(), now: Date.now() }
	const facts = await bounded_pool.bounded_map(
		tree_sweep.parse(porcelain),
		READ_CONCURRENCY,
		async (entry) => await read_facts(entry, context),
	)

	return within(facts, scope).map((fact) => ({
		registration: fact.registration,
		is_agent: fact.is_agent,
		verdict: tree_sweep.classify(fact),
	}))
}

// Deletes the removed tree's `worktree-agent-*` branch only while its tip is still the HEAD read, so a
// commit landed after the read stays reachable.
async function delete_agent_reference(registration: Registration): Promise<void> {
	const reference = tree_sweep.agent_reference(registration)

	if (reference === undefined || registration.head === undefined) return
	await git_worktree.reference_delete_at(reference, registration.head)
}

async function apply_entry(entry: Entry): Promise<void> {
	const { registration, verdict } = entry

	if (verdict.action === 'prune') {
		if (registration.lock !== undefined) await git_worktree.worktree_unlock(registration.path)

		return
	}

	await git_worktree.worktree_remove_clean(registration.path)
	await delete_agent_reference(registration)
}

async function is_applied_cleanly(entry: Entry): Promise<boolean> {
	try {
		await apply_entry(entry)

		return true
	} catch (error: unknown) {
		console.error(
			`tree:sweep: ${path.basename(entry.registration.path)}: ${error_text.message_of(error)}`,
		)

		return false
	}
}

// One entry at a time: a branch deletion takes no work-tree lock, and two at once race on the refs.
async function apply_all(entries: ReadonlyArray<Entry>): Promise<number> {
	let failures = 0

	for (const entry of entries) {
		// eslint-disable-next-line no-await-in-loop -- sequential on purpose, see above
		if (!(await is_applied_cleanly(entry))) failures += 1
	}

	if (entries.some((entry) => entry.verdict.action === 'prune')) await git_worktree.worktree_prune()

	return failures
}

function report(entries: ReadonlyArray<Entry>, is_applied: boolean): void {
	const agents = entries.filter((entry) => entry.is_agent)
	const rows = agents.map((entry) => tree_sweep.format_row(entry.registration.path, entry.verdict))
	const verdicts = agents.map((entry) => entry.verdict)
	const outside = entries.length - agents.length

	console.info([tree_sweep.summary(verdicts, outside, is_applied), ...rows].join(LINE_SEPARATOR))
}

interface TreelessBranch {
	reference: string
	tip: string
}

// `worktree-agent-*` branches left behind once their work tree went away by another route: every such
// branch, minus those a work tree still has checked out.
async function treeless_agent_branches(): Promise<Array<TreelessBranch>> {
	const [porcelain, listed] = await Promise.all([
		git_worktree.worktree_list(),
		git_spawn.read([FOR_EACH_REF, '--format=%(refname) %(objectname)', AGENT_REFS]),
	])
	const checked_out = new Set(tree_sweep.parse(porcelain).map((entry) => entry.branch))

	return lines_of(listed)
		.map((line) => line.split(' '))
		.map(([reference = '', tip = '']) => ({ reference, tip }))
		.filter((branch) => !checked_out.has(branch.reference))
}

// A tip the default branch holds and has moved past. One level with it may be a branch whose work
// tree `git worktree add -b` has not yet written, so it waits for the next sweep.
async function is_behind_main(tip: string, default_branch: string): Promise<boolean> {
	const references = [default_branch, `${ORIGIN_PREFIX}${default_branch}`]
	const answers = await Promise.all(
		references.map(async (reference) => {
			if (!(await is_ancestor(tip, reference))) return false

			return (await git_spawn.read(['rev-list', '-1', `${tip}..${reference}`])) !== ''
		}),
	)

	return answers.includes(true)
}

// Deletes one branch the default branch has moved past, only while its tip is still the one read; an
// unmerged one stays. Returns whether it failed.
async function is_treeless_branch_failed(
	branch: TreelessBranch,
	default_branch: string,
): Promise<boolean> {
	if (!(await is_behind_main(branch.tip, default_branch))) return false

	try {
		await git_worktree.reference_delete_at(branch.reference, branch.tip)

		return false
	} catch (error: unknown) {
		console.error(`tree:sweep: ${branch.reference}: ${error_text.message_of(error)}`)

		return true
	}
}

// Sequential, as `apply_all`: two ref deletions at once race on the refs. Any other local branch stays.
async function sweep_treeless_branches(): Promise<number> {
	const default_branch = await git_command.get_default_branch()
	const branches = await treeless_agent_branches()
	let failures = 0

	for (const branch of branches) {
		// eslint-disable-next-line no-await-in-loop -- sequential on purpose, see above
		if (await is_treeless_branch_failed(branch, default_branch)) failures += 1
	}

	return failures
}

// Lists every tree in `scope` (all of them when `undefined`) with its verdict, and with `is_applied`
// removes and prunes the actionable ones, then the merged branches no work tree holds; the exit code
// counts a tree or branch that failed to apply.
async function sweep(is_applied: boolean, scope?: ReadonlySet<string>): Promise<number> {
	const entries = await read_entries(scope)
	const actionable = entries.filter((entry) => entry.verdict.action !== 'keep')
	const tree_failures = is_applied ? await apply_all(actionable) : 0
	const branch_failures = is_applied ? await sweep_treeless_branches() : 0
	const failures = tree_failures + branch_failures

	report(entries, is_applied)

	return failures === 0 ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE
}

// `--apply` over the trees whose HEAD is a commit the merge of `tip` brought into `target` — the
// producer trees of one merged branch, removed however fresh — and the trees whose HEAD the default
// branch already holds: a tree parked on an older main commit never advances, so no merge would bring
// its HEAD in. Of those, `classify` keeps one whose last git write (index) is within the last day, which
// may be another lane's live producer started on main's tip. A tree on another, unmerged `wip/` branch is never a candidate.
async function apply_merged(tip: string, target: string): Promise<number> {
	return await sweep(true, await merged_commits(tip, target))
}

const tree_sweep_repo = { apply_merged, sweep }

export { tree_sweep_repo }
