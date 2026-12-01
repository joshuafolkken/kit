import { realpath, stat, unlink } from 'node:fs/promises'
import path from 'node:path'
import { USAGE_ERROR_EXIT_CODE } from '#scripts/josh/josh-composite-arguments'
import { error_text } from '#scripts/lib/error-message'
import { git_checkpoint } from './git-checkpoint'
import { git_command } from './git-command'

// `josh git:remove <path>` — a no-filing producer deletes one file in its own worktree
// (joshuafolkken/kit#9219). The producer hook refuses `rm` and `git rm`, whose arguments can name a
// directory, a wildcard or a path outside the tree, so it passes this one command instead
// (`producer-checkpoint.ts`) and the target is checked here: one regular file, named, whose entry
// and resolved target both sit inside this linked worktree off the default branch. Tracked or not,
// it is only unlinked; the next `git:checkpoint` stages the deletion with `git add -A`.
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const USAGE = 'usage: pnpm josh git:remove <path>'
const WILDCARD = /[*?{[]/u
const PARENT = '..'
const GIT_METADATA = '.git'

interface Located {
	// The directory entry the unlink removes, its directory resolved.
	readonly entry: string
	// What the entry resolves to, through any symbolic link.
	readonly real: string
}

// The one named path, or undefined when the arguments are not exactly one plain path.
function usage_target(argv: ReadonlyArray<string>): string | undefined {
	const [target = '', ...rest] = argv
	const is_plain = target.trim() !== '' && !WILDCARD.test(target)

	return is_plain && rest.length === 0 ? target : undefined
}

function segments(root: string, file: string): ReadonlyArray<string> {
	return path.relative(root, file).split(path.sep)
}

function is_inside(root: string, file: string): boolean {
	const relative = path.relative(root, file)

	return relative !== '' && !path.isAbsolute(relative) && segments(root, file)[0] !== PARENT
}

// Case-folded and on every segment: a case-insensitive file system (the macOS default) resolves
// `.GIT` to the worktree's `.git` file, and a nested `.git` is another repository's metadata.
function is_git_metadata(root: string, file: string): boolean {
	return segments(root, file).some((segment) => segment.toLowerCase() === GIT_METADATA)
}

async function located(target: string): Promise<Located | undefined> {
	const resolved = path.resolve(target)

	try {
		const directory = await realpath(path.dirname(resolved))

		return { entry: path.join(directory, path.basename(resolved)), real: await realpath(resolved) }
	} catch {
		return undefined
	}
}

function placement_refusal(root: string, found: Located): string | undefined {
	if (!is_inside(root, found.entry) || !is_inside(root, found.real)) return 'outside this worktree'

	const is_metadata = is_git_metadata(root, found.entry) || is_git_metadata(root, found.real)

	return is_metadata ? 'git metadata' : undefined
}

// The file to unlink, or why `target` is not one regular file inside `root`.
async function checked(root: string, target: string): Promise<Located | string> {
	const found = await located(target)
	if (found === undefined) return 'no such file'
	const placement = placement_refusal(root, found)
	if (placement !== undefined) return placement
	const stats = await stat(found.real)

	return stats.isFile() ? found : 'not a regular file'
}

function failed(reason: string): number {
	console.error(`josh git:remove: ${reason}`)

	return FAILURE_EXIT_CODE
}

async function remove(target: string): Promise<number> {
	const root = await realpath(await git_command.repository_root())
	const found = await checked(root, target)
	if (typeof found === 'string') return failed(`${target}: ${found}`)

	console.info(`josh git:remove: removing ${path.relative(root, found.entry)}`)
	await unlink(found.entry)

	return SUCCESS_EXIT_CODE
}

async function removed(target: string): Promise<number> {
	try {
		return await remove(target)
	} catch (error) {
		return failed(error_text.message_of(error))
	}
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const target = usage_target(argv)

	if (target === undefined) {
		console.error(USAGE)

		return USAGE_ERROR_EXIT_CODE
	}

	const problem = await git_checkpoint.refusal()

	return problem === undefined ? await removed(target) : failed(problem)
}

const git_remove = { run }

export { git_remove }
