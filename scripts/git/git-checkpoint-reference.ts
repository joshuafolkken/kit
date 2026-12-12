import { SUITE_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { git_checkpoint_tip } from './git-checkpoint-tip'
import { git_command } from './git-command'
import { git_spawn } from './git-spawn'

// **Moving `wip/<name>` never drops a commit.** Several producers may checkpoint one `wip/<name>` from
// their own worktrees at once; a forced move to one producer's HEAD would silently take the other's
// commits off the branch. So the ref moves only forward — its tip must be an ancestor of HEAD — and
// only by compare-and-swap, so a move by another producer between the read and the write is refused
// too. Either refusal leaves the work committed on this worktree's branch and names the remedy:
// checkpoint again, which takes the other producer's commits in first.
//
// **Taking `wip/<name>` in is the checkpoint's own step.** A producer is never handed a bare
// `git merge wip/<name>` — the auto-mode classifier refuses one — so `take_in` merges the branch tip
// into this worktree's branch: a fast-forward where git can, else a merge commit with a checkpoint
// subject, so the ship's tip guard (`git-checkpoint-tip.ts`) still refuses it. A conflict stops the
// checkpoint with the files left for the producer to resolve; the re-run commits the resolution, as
// `has_work` in `git-checkpoint.ts` sees the waiting `MERGE_HEAD`.

// The old value `git update-ref` reads as "the ref must not exist yet", for any object format.
const ABSENT = ''
// Lefthook is skipped for a checkpoint's commits, the take-in merge included: a checkpoint is not a finish.
const NO_HOOKS = { LEFTHOOK: '0' }

async function resolves(arguments_: Array<string>): Promise<boolean> {
	try {
		await git_spawn.read(arguments_)

		return true
	} catch {
		return false
	}
}

async function tip_of(reference: string): Promise<string> {
	try {
		return await git_spawn.read(['rev-parse', '--verify', '--quiet', reference])
	} catch {
		return ABSENT
	}
}

async function is_behind_head(tip: string): Promise<boolean> {
	if (tip === ABSENT) return true

	return await resolves(['merge-base', '--is-ancestor', tip, 'HEAD'])
}

function rerun(name: string): string {
	return `run \`pnpm josh git:checkpoint ${name} "<what>"\` again`
}

async function refusal(name: string, cause: string, remedy: string): Promise<Error> {
	const [branch, head] = await Promise.all([
		git_command.branch(),
		git_spawn.read(['rev-parse', '--short', 'HEAD']),
	])

	return new Error(
		`${cause}; the work stays committed on ${branch} at ${head} and wip/${name} was not moved — ${remedy}`,
	)
}

// Only a merge left waiting on `MERGE_HEAD` stopped on a conflict; any other failure (a timeout, a
// refused merge) left nothing to resolve, so its output above is what names the cause.
async function merge_refusal(name: string, source: string): Promise<Error> {
	if (await resolves(['rev-parse', '--verify', '--quiet', 'MERGE_HEAD'])) {
		const cause = `merging wip/${source} in stopped on a conflict`

		return await refusal(name, cause, `resolve the conflicted files, then ${rerun(name)}`)
	}

	const cause = `merging wip/${source} in failed with no conflict to resolve`

	return await refusal(name, cause, `read the merge output above, then ${rerun(name)}`)
}

// `source` names the branch taken in: `wip/<name>` itself, or another `wip/<source>` a producer
// consolidates into this one before the finish (`josh git:checkpoint <name> "<what>" --merge <source>`).
async function take_in(name: string, source: string = name): Promise<void> {
	if (await is_behind_head(await tip_of(`refs/heads/wip/${source}`))) return

	try {
		const subject = git_checkpoint_tip.checkpoint_subject(`take in wip/${source}`)

		await git_spawn.with_output('merge', ['-m', subject, `wip/${source}`], {
			environment: NO_HOOKS,
			timeout_ms: SUITE_TIMEOUT_MS,
		})
	} catch {
		throw await merge_refusal(name, source)
	}
}

// A named `wip/<source>` that does not exist is a typo, not a branch already taken in.
async function take_in_other(name: string, source: string): Promise<void> {
	if ((await tip_of(`refs/heads/wip/${source}`)) === ABSENT) {
		const remedy = `name an existing branch, then ${rerun(name)}`

		throw await refusal(name, `wip/${source} does not exist`, remedy)
	}

	await take_in(name, source)
}

async function advance(name: string): Promise<void> {
	const reference = `refs/heads/wip/${name}`
	const tip = await tip_of(reference)

	if (!(await is_behind_head(tip))) {
		throw await refusal(name, `wip/${name} has commits this worktree lacks`, rerun(name))
	}

	const head = await git_spawn.read(['rev-parse', 'HEAD'])

	if (!(await resolves(['update-ref', reference, head, tip]))) {
		throw await refusal(name, `wip/${name} moved while this checkpoint ran`, rerun(name))
	}
}

const git_checkpoint_reference = { NO_HOOKS, advance, resolves, take_in, take_in_other }

export { git_checkpoint_reference }
