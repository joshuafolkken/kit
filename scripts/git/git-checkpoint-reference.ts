import { git_command } from './git-command'
import { git_spawn } from './git-spawn'

// **Moving `wip/<name>` never drops a commit.** Several producers may checkpoint one `wip/<name>` from
// their own worktrees at once; a forced move to one producer's HEAD would silently take the other's
// commits off the branch. So the ref moves only forward — its tip must be an ancestor of HEAD — and
// only by compare-and-swap, so a move by another producer between the read and the write is refused
// too. Either refusal leaves the work committed on this worktree's branch and names the remedy: merge
// `wip/<name>` in, then checkpoint again.

// The old value `git update-ref` reads as "the ref must not exist yet", for any object format.
const ABSENT = ''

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

async function refusal(name: string, cause: string): Promise<Error> {
	const [branch, head] = await Promise.all([
		git_command.branch(),
		git_spawn.read(['rev-parse', '--short', 'HEAD']),
	])

	return new Error(
		`${cause}; the work stays committed on ${branch} at ${head} and wip/${name} was not moved — run \`git merge wip/${name}\`, then \`pnpm josh git:checkpoint ${name} "<what>"\` again`,
	)
}

async function advance(name: string): Promise<void> {
	const reference = `refs/heads/wip/${name}`
	const tip = await tip_of(reference)

	if (!(await is_behind_head(tip))) {
		throw await refusal(name, `wip/${name} has commits this worktree lacks`)
	}

	const head = await git_spawn.read(['rev-parse', 'HEAD'])

	if (!(await resolves(['update-ref', reference, head, tip]))) {
		throw await refusal(name, `wip/${name} moved while this checkpoint ran`)
	}
}

const git_checkpoint_reference = { advance, resolves }

export { git_checkpoint_reference }
