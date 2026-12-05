// **A park offers only options that move the lane** (joshuafolkken/kit#9361): pushing the head the pull
// request already has sends no `synchronize` event, so CI never starts and the lane stays where it
// parked. An option that pushes again names the new commit it pushes; one naming none is refused.

const PUSH_AGAIN = /再\s*push|\bre-?push\b/iu
const NEW_COMMIT = /コミット|commit/iu
const NO_COMMIT = /コミット(?:なし|無し|せず|しない)|\b(?:no|without)\s+(?:new\s+)?commit/iu

function names_commit(title: string): boolean {
	return NEW_COMMIT.test(title) && !NO_COMMIT.test(title)
}

function problem_of(title: string | undefined, name: string): string | undefined {
	if (title === undefined || !PUSH_AGAIN.test(title) || names_commit(title)) return undefined

	return `${name} pushes the head again with no new commit, which starts no CI (an unchanged head sends no synchronize event); name the commit it pushes, or rerun the failed check with \`gh run rerun <run-id> --failed\``
}

const run_park_push_again = { problem_of }

export { run_park_push_again }
