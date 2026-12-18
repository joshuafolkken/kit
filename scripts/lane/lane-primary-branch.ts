import { git_directory } from '#scripts/discovery/git-directory'
import { git_command } from '#scripts/git/git-command'
import { run_hold } from '#scripts/run/hold/run-hold'

// A branch can be checked out in one work tree only, so a lane cannot open on a branch the primary
// checkout still holds — what a previous attempt leaves behind (joshuafolkken/kit#9940). A clean
// primary with no hold is put back on the default branch; one with changes or a hold is left alone,
// because switching it would carry or lose work another session owns.

function is_held(directory: string): boolean {
	const own = git_directory.own_git_directory(directory)

	if (own === undefined) return false

	return run_hold.read_hold(run_hold.hold_path(own)).kind !== 'free'
}

async function refusal_reason(root: string): Promise<string | undefined> {
	if ((await git_command.status(root)) !== '') return 'has uncommitted changes'

	return is_held(root) ? 'is held by a run' : undefined
}

async function refuse(root: string, branch: string, reason: string): Promise<never> {
	const default_branch = await git_command.get_default_branch()

	throw new Error(
		`The main checkout ${root} is on ${branch} and ${reason}, so the lane cannot open on that branch and the checkout was left as it is. Finish or release it there with \`pnpm --dir ${root} josh run:release --force\` (a hold) or \`pnpm --dir ${root} josh git\` (changes), put it on ${default_branch}, then open the lane again.`,
	)
}

async function free_branch(root: string, branch: string): Promise<void> {
	if ((await git_command.branch_at(root)) !== branch) return

	const reason = await refusal_reason(root)

	if (reason !== undefined) await refuse(root, branch, reason)

	const default_branch = await git_command.get_default_branch()

	await git_command.checkout_at(root, default_branch)
}

const lane_primary_branch = { free_branch }

export { lane_primary_branch }
