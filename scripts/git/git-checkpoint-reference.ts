import { SUITE_TIMEOUT_MS } from '#scripts/lib/timeouts'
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
// into this worktree's branch: a fast-forward where git can, else a merge commit. A conflict stops the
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

async function take_in(name: string): Promise<void> {
	if (await is_behind_head(await tip_of(`refs/heads/wip/${name}`))) return

	try {
		await git_spawn.with_output('merge', ['--no-edit', `wip/${name}`], {
			environment: NO_HOOKS,
			timeout_ms: SUITE_TIMEOUT_MS,
		})
	} catch {
		const cause = `merging wip/${name} in stopped on a conflict`

		throw await refusal(name, cause, `resolve the conflicted files, then ${rerun(name)}`)
	}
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

const git_checkpoint_reference = { NO_HOOKS, advance, resolves, take_in }

export { git_checkpoint_reference }
