// After a merged child is closed and counted, the run removes what the no-filing session left behind, so
// that session can close right after `run:handoff kickoff new --wip <name>`: the producer work trees of
// the `wip/<name>` branch the Issue's adopt-branch row names — those whose HEAD is a commit its merge
// brought into the default branch, judged by `tree:sweep` — then the branch itself, local and on
// `origin`, once its tip is in the default branch. `origin/<default>` is fetched first: the merge just
// landed there, and a `main:sync` that was held or failed leaves the remote-tracking ref behind it. A
// local tip the fetched default branch lacks keeps the trees and the local branch, and says so on stderr.
// A tree on a main commit or another branch is never touched. The user pre-authorized both as the run's
// Tier C exception (`operating-rules.md` → "git-rules"). Each delete names the tip it checked, so a
// commit landed after the read stays reachable.
// A failure is one line on stderr and never fails the merge.
// Accepted residual risk: a live, unlocked tree of this same wip's own agents can be removed once its PR
// merges. The removal passes no `--force`, so a tree holding uncommitted work stays and none is lost.

import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { git_worktree } from '#scripts/git/git-worktree'
import { issue_body_adopt_branch } from '#scripts/issue/issue-body-adopt-branch'
import { session_cite } from '#scripts/issue/session-cite'
import { error_text } from '#scripts/lib/error-message'
import { tree_sweep } from '#scripts/run/tree-sweep'
import { tree_sweep_repo } from '#scripts/run/tree-sweep-repo'
import { run_merge_close } from './run-merge-close'

const HEADS_PREFIX = 'refs/heads/'
const ORIGIN_PREFIX = 'refs/remotes/origin/'
const FIELD_SEPARATOR = '\t'

// Whether a registered work tree has `reference` checked out: `update-ref -d` would delete it anyway and
// leave that tree on a branch that no longer exists, and the tree may hold work.
async function is_checked_out(reference: string): Promise<boolean> {
	const registrations = tree_sweep.parse(await git_worktree.worktree_list())

	return registrations.some((registration) => registration.branch === reference)
}

// `rev-parse --verify --quiet` exits non-zero for a branch that is not here.
async function local_tip(reference: string): Promise<string | undefined> {
	try {
		return await git_spawn.read(['rev-parse', '--verify', '--quiet', reference])
	} catch {
		return undefined
	}
}

// The branch's tip on `origin`; `undefined` when origin has no such branch.
async function remote_tip(branch: string): Promise<string | undefined> {
	const listed = await git_worktree.ls_remote_branch(branch)
	const [tip = ''] = listed.split(FIELD_SEPARATOR)

	return tip === '' ? undefined : tip
}

// The tip when the default branch contains it; `undefined` for no tip or one main lacks.
async function merged_tip(tip: string | undefined, main: string): Promise<string | undefined> {
	if (tip === undefined) return undefined

	return (await git_ancestor.is_ancestor(tip, main)) ? tip : undefined
}

async function delete_local(reference: string, tip: string | undefined): Promise<void> {
	if (tip === undefined || (await is_checked_out(reference))) return
	await git_worktree.reference_delete_at(reference, tip)
}

// The lease names the tip read, so a push that landed after the read is refused, not deleted.
async function delete_remote(branch: string, main: string): Promise<void> {
	const tip = await merged_tip(await remote_tip(branch), main)

	if (tip === undefined) return

	const reference = `${HEADS_PREFIX}${branch}`

	// A ref deletion pushes no code: the pre-push hook (install, audit, unit tests) has nothing to verify.
	await git_spawn.read_remote([
		'push',
		'--no-verify',
		`--force-with-lease=${reference}:${tip}`,
		'origin',
		`:${reference}`,
	])
}

// The sweep's report goes to stderr: `run:merge`'s stdout carries only the next child or a verdict.
async function sweep_trees(tip: string, main: string): Promise<void> {
	await run_merge_close.with_notes_on_stderr(async () => {
		await tree_sweep_repo.apply_merged(tip, main)
	})
}

// The remote-tracking default branch, fetched now: the merge this cleanup follows is on `origin`, and a
// held or failed `main:sync` leaves the local ref without it. A failed fetch throws into `clean`.
async function fetched_main(): Promise<string> {
	const default_branch = await git_command.get_default_branch()

	await git_command.fetch_branch(default_branch)

	return `${ORIGIN_PREFIX}${default_branch}`
}

// The local tip when `main` contains it. A tip `main` lacks is one stderr line, so a skip is never silent.
async function merged_local_tip(
	child: string,
	reference: string,
	main: string,
): Promise<string | undefined> {
	const tip = await local_tip(reference)
	const merged = await merged_tip(tip, main)

	if (tip !== undefined && merged === undefined) {
		console.error(
			`${session_cite.issue(child)}: post-merge cleanup skipped — the tip ${tip} of ${reference} is not in ${main}`,
		)
	}

	return merged
}

// The trees go first: a producer tree is the one place the wip branch may still be checked out.
async function clean_branch(child: string): Promise<void> {
	const present = await issue_body_adopt_branch.read_issue(child)

	if (present.kind !== 'row') return

	const { branch } = present.row
	const main = await fetched_main()
	const reference = `${HEADS_PREFIX}${branch}`
	const tip = await merged_local_tip(child, reference, main)

	if (tip !== undefined) await sweep_trees(tip, main)
	await delete_local(reference, tip)
	await delete_remote(branch, main)
}

async function clean(child: string): Promise<void> {
	try {
		await clean_branch(child)
	} catch (error: unknown) {
		console.error(
			`${session_cite.issue(child)}: post-merge cleanup skipped — ${error_text.message_of(error)}`,
		)
	}
}

const run_merge_cleanup = { clean }

export { run_merge_cleanup }
