// joshuafolkken/kit#9148: the lane entry takes in the wip branch the Issue body's adopt-branch row names,
// right after the tree is synchronized with main. `claim_run` calls it for the root and the lane child
// alike, so every lane — a `kickoff new` Issue a later `backlogrun` picks up included — passes here. A
// branch already taken in is left alone; anything it cannot take in stops the entry with the reason,
// never a silent rebuild. The `wip/` branch itself is never deleted here.

import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_command } from '#scripts/git/git-command'
import { get_exit_code, has_timed_out } from '#scripts/git/git-execa-error'
import { git_spawn } from '#scripts/git/git-spawn'
import { git_stash } from '#scripts/git/stash/git-stash'
import { issue_body_adopt_branch, type AdoptBranch } from '#scripts/issue/issue-body-adopt-branch'
import { issue_cite } from '#scripts/issue/issue-cite'
import { SUITE_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { wip_verdict_carry } from '#scripts/run/wip-verdict/wip-verdict-carry'
import type { EntryRequest } from './run-entry-children'
import { run_entry_sync, type EntryStop } from './run-entry-sync'

const REASON = 'the Issue names a wip branch the lane could not take in — see the run:entry output'
const RECOMMENDED =
	'Make the named commit reachable on its branch here (or fix the row), then resume'
const RECOMMENDED_CONFLICT = 'Merge the named commit by hand, resolving the conflict, then resume'
const RECOMMENDED_FAILED = 'Fix the git failure the run:entry output reports, then resume'
const HEAD = 'HEAD'
const TAIL_LINES = 3

function stop_of(note: string, recommended: string = RECOMMENDED): EntryStop {
	return { report: `(adopt branch: ${note})`, notice: { reason: REASON, recommended } }
}

const { is_ancestor, succeeds } = git_ancestor

// The branch here, fetched from `origin` when absent; another machine's local `wip/` stays unreachable.
async function has_branch(branch: string): Promise<boolean> {
	if (await succeeds(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])) return true

	try {
		await git_spawn.read_remote(['fetch', '--no-tags', 'origin', `${branch}:${branch}`])

		return true
	} catch {
		return false
	}
}

// joshuafolkken/kit#9178: the merge commit's message cites the Issue. A lane branch's `commit-msg` hook
// refuses a message without `#N`, and git's default `Merge commit '<sha>'` has none — every take-in
// failed there while the report said "conflicted".
function merge_message(row: AdoptBranch, issue_number: string): string {
	return `Take in ${row.sha} from ${row.branch} ${issue_cite.plain_for('github', issue_number)}`
}

function output_of(error: unknown, stream: 'stderr' | 'stdout'): string {
	if (typeof error !== 'object' || error === null) return ''

	const value: unknown = Reflect.get(error, stream)

	return typeof value === 'string' ? value : ''
}

// What git (or a hook it ran) said last, and how it ended — a timeout says so, as a killed git prints
// nothing of its own.
function failure_of(error: unknown): string {
	if (has_timed_out(error)) return `timed out after ${String(SUITE_TIMEOUT_MS)}ms`

	const lines = `${output_of(error, 'stdout')}\n${output_of(error, 'stderr')}`
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '')

	return `exited with code ${String(get_exit_code(error) ?? 'unknown')}: ${lines.slice(-TAIL_LINES).join(' / ')}`
}

// Only unmerged paths make a conflict; any other failure is reported as git's own output, never as a
// conflict to resolve by hand. Either way a merge left in progress is aborted.
async function failed(row: AdoptBranch, error: unknown): Promise<EntryStop> {
	const conflicted = await git_stash.unmerged_paths()

	await succeeds(['merge', '--abort'])
	const subject = `merging ${row.sha} from ${row.branch}`

	if (conflicted.length === 0) {
		return stop_of(`${subject} ${failure_of(error)}; aborted`, RECOMMENDED_FAILED)
	}

	return stop_of(
		`${subject} conflicted in ${conflicted.join(', ')}; aborted — merge it by hand`,
		RECOMMENDED_CONFLICT,
	)
}

// The row's commit merged — not the branch's tip, which may have moved on. Never a fast-forward: the
// wip tip may be a `WIP checkpoint:` commit, which the ship refuses as the lane's tip. The merge runs the
// `commit-msg` hook, whose launch may rebuild a `dist` the merge just made stale, so it takes the
// hook-running budget, not a local command's.
async function merged(row: AdoptBranch, issue_number: string): Promise<EntryStop | undefined> {
	try {
		await git_spawn.read(
			['merge', '--no-ff', '-m', merge_message(row, issue_number), row.sha],
			SUITE_TIMEOUT_MS,
		)

		return undefined
	} catch (error) {
		return await failed(row, error)
	}
}

async function from_branch(row: AdoptBranch, issue_number: string): Promise<EntryStop | undefined> {
	if (!(await is_ancestor(row.sha, row.branch))) {
		return stop_of(`${row.sha} is not on ${row.branch}`)
	}

	return await merged(row, issue_number)
}

// Whether `origin/<default>` already holds the commit, read after a fresh fetch where one succeeds. Another
// lane that adopted the same commit may have merged it after this lane synchronized, and its post-merge
// cleanup may delete the branch at any moment; the commit is then merged from `origin/<default>`, read
// before the branch so a deletion mid-adopt cannot strand the lane.
async function is_in_default(sha: string): Promise<boolean> {
	const default_branch = await git_command.get_default_branch()

	try {
		await git_command.fetch_branch(default_branch)
	} catch {
		// The last fetched `origin/<default>` answers; a commit it lacks still stops the entry.
	}

	return await is_ancestor(sha, `origin/${default_branch}`)
}

async function adopted(row: AdoptBranch, issue_number: string): Promise<EntryStop | undefined> {
	if (await is_ancestor(row.sha, HEAD)) return undefined
	if (await is_in_default(row.sha)) return await merged(row, issue_number)
	if (await has_branch(row.branch)) return await from_branch(row, issue_number)

	return stop_of(`no branch ${row.branch} here or on origin to take ${row.sha} from`)
}

// joshuafolkken/kit#9236: the verdicts of the branch `adopt` took in. Called once the issue baseline is
// recorded: a carried review stands for the issue as this entry read it, and an update taken in after it
// makes the review stale (`issue-watch-gate.ts`). A miss never stops the entry: the run verifies as usual.
async function carry_verdict(issue_number: string): Promise<void> {
	const present = await issue_body_adopt_branch.read_issue(issue_number)

	if (present.kind === 'row') await wip_verdict_carry.carry(issue_number, present.row.branch)
}

// The entry's stop when the row cannot be taken in or the body cannot be read; `undefined` without a row
// or once it is in.
async function adopt(issue_number: string): Promise<EntryStop | undefined> {
	const present = await issue_body_adopt_branch.read_issue(issue_number)

	if (present.kind === 'malformed') return stop_of(present.note)

	return present.kind === 'row' ? await adopted(present.row, issue_number) : undefined
}

// The entry's synchronization: the tree synchronized with main, then the row's branch taken in.
async function synced(request: EntryRequest): Promise<EntryStop | undefined> {
	return (await run_entry_sync.sync(request)) ?? (await adopt(request.issue_number))
}

const run_entry_adopt_branch = { adopt, carry_verdict, synced }

export { run_entry_adopt_branch }
