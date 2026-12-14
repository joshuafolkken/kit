#!/usr/bin/env tsx
import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { PORCELAIN_FLAG } from '#scripts/git/constants'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { git_worktree } from '#scripts/git/git-worktree'
import { bounded_pool } from '#scripts/lib/bounded-pool'
import { cli_entry } from '#scripts/lib/cli-entry'
import { error_text } from '#scripts/lib/error-message'
import { tree_sweep, type Registration, type TreeFacts, type Verdict } from './tree-sweep'

// `josh tree:sweep [--apply]` — lists the producer work trees under `.claude/worktrees/agent-*` with
// what may happen to each (`tree-sweep.ts` decides), and with `--apply` removes and prunes them
// (joshuafolkken/kit#9367). Without the flag nothing is written. The removal passes no `--force`, so
// git refuses a tree that gained work after it was read, and a `wip/` branch is never deleted.

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const APPLY_FLAG = '--apply'
const USAGE = `Usage: josh tree:sweep [${APPLY_FLAG}]`
const LINE_SEPARATOR = '\n'
const WIP_REFS = 'refs/heads/wip/'
const ORIGIN_PREFIX = 'refs/remotes/origin/'
// Keeps git status from writing its refreshed stat cache back to the index of a tree it only reads.
const NO_OPTIONAL_LOCKS_FLAG = '--no-optional-locks'
// Trees read at once: each runs four git reads, and hundreds at once outlast git_spawn's timeout.
const READ_CONCURRENCY = 4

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
		'for-each-ref',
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

// What every tree is read against: the agent root, the default branch and this process's working
// directory, as a real path.
interface Context {
	root: string
	default_branch: string
	cwd: string
}

// A directory removed by another process mid-sweep holds nothing.
function holds_cwd(directory: string, cwd: string): boolean {
	try {
		return tree_sweep.contains(realpathSync(directory), cwd)
	} catch {
		return false
	}
}

async function read_facts(registration: Registration, context: Context): Promise<TreeFacts> {
	const is_agent = tree_sweep.is_agent(registration.path, context.root)
	const has_directory = existsSync(registration.path)
	const is_current = holds_cwd(registration.path, context.cwd)
	const flags = { is_current, is_dirty: false, is_in_main: false }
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
// `tip`, so a later merge does not move it. A tree parked on any earlier target commit, or on a branch
// merged before, is outside; a `tip` target lacks, or took in by fast-forward, brings in none.
async function merged_commits(tip: string, target: string): Promise<Set<string>> {
	const chain = ['rev-list', '--first-parent', '--ancestry-path', '--reverse', `${tip}..${target}`]
	const [merge] = lines_of(await git_spawn.read(chain))

	if (merge === undefined) return new Set()

	return new Set(lines_of(await git_spawn.read(['rev-list', tip, `^${merge}^1`])))
}

// The registrations whose HEAD is in `scope`; `undefined` keeps them all.
function within(
	registrations: ReadonlyArray<Registration>,
	scope: ReadonlySet<string> | undefined,
): Array<Registration> {
	if (scope === undefined) return [...registrations]

	return registrations.filter((entry) => entry.head !== undefined && scope.has(entry.head))
}

async function read_entries(scope: ReadonlySet<string> | undefined): Promise<Array<Entry>> {
	const [porcelain, root, default_branch] = await Promise.all([
		git_worktree.worktree_list(),
		agent_root(),
		git_command.get_default_branch(),
	])
	const context = { root, default_branch, cwd: realpathSync(process.cwd()) }
	const facts = await bounded_pool.bounded_map(
		within(tree_sweep.parse(porcelain), scope),
		READ_CONCURRENCY,
		async (entry) => await read_facts(entry, context),
	)

	return facts.map((fact) => ({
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

async function sweep(is_applied: boolean, scope?: ReadonlySet<string>): Promise<number> {
	const entries = await read_entries(scope)
	const actionable = entries.filter((entry) => entry.verdict.action !== 'keep')
	const failures = is_applied ? await apply_all(actionable) : 0

	report(entries, is_applied)

	return failures === 0 ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const is_applied = argv.join(' ') === APPLY_FLAG

	if (is_applied || argv.length === 0) return await sweep(is_applied)

	console.error(USAGE)

	return FAILURE_EXIT_CODE
}

// `--apply` over only the trees whose HEAD is a commit the merge of `tip` brought into `target` — the
// producer trees of one merged branch. A tree on main or on any other branch is never a candidate.
async function apply_merged(tip: string, target: string): Promise<number> {
	return await sweep(true, await merged_commits(tip, target))
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const tree_sweep_cli = { apply_merged, run }

if (cli_entry.is_main(import.meta.url)) await main(cli_entry.command_arguments())

export { tree_sweep_cli }
