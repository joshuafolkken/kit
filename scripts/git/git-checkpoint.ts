import { USAGE_ERROR_EXIT_CODE } from '#scripts/josh/josh-composite-arguments'
import { error_text } from '#scripts/lib/error-message'
import { SUITE_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { git_checkpoint_markers } from './git-checkpoint-markers'
import { git_checkpoint_reference } from './git-checkpoint-reference'
import { git_checkpoint_tip } from './git-checkpoint-tip'
import { git_command } from './git-command'
import { git_spawn } from './git-spawn'
import { git_worktree } from './git-worktree'

// `josh git:checkpoint <name> "<what>"` — a no-filing producer's save point (joshuafolkken/kit#9091).
// The settings deny list and the index rule refuse a raw `git add` / `git commit`, so the producer
// hook passes this one command instead (`producer-checkpoint.ts`). It stages everything, commits a
// `WIP checkpoint:` subject with lefthook skipped — a checkpoint is not a finish, so the ship refuses
// one left on the tip (`git-checkpoint-tip.ts`) — takes in `wip/<name>` as other producers on the same
// branch moved it, and points `wip/<name>` at the result for the next producer.
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const USAGE = 'usage: pnpm josh git:checkpoint <name> "<what>" [--merge <other>]'
const NAME = /^\w[\w.-]*$/u
// `--merge <other>` takes another `wip/<other>` in too — the consolidation before the finish, where a
// producer merges the other work branches into the one kept.
const MERGE_OPTION = '--merge'

// A work name `wip/<name>` can carry — shared with `josh producer:brief`, which names the same branch.
function is_name(name: string): boolean {
	return NAME.test(name)
}

function is_option(rest: ReadonlyArray<string>): boolean {
	if (rest.length === 0) return true
	const [option, other = '', ...extra] = rest

	return option === MERGE_OPTION && NAME.test(other) && extra.length === 0
}

function is_usage(argv: ReadonlyArray<string>): boolean {
	const [name = '', what = '', ...rest] = argv

	return NAME.test(name) && what.trim() !== '' && is_option(rest)
}

// Why this checkout takes no checkpoint, or `undefined` when it does — shared with `josh git:remove`,
// whose deletion the next checkpoint carries.
async function refusal(): Promise<string | undefined> {
	if (!(await git_worktree.is_linked())) return 'not a linked worktree — a checkpoint stays in one'
	const [branch, default_branch] = await Promise.all([
		git_command.branch(),
		git_command.get_default_branch(),
	])

	return branch === default_branch ? `on ${branch}, the default branch` : undefined
}

// A staged change, or a merge waiting for its commit — the take-in of `wip/<name>` may stop on a
// conflict, and the re-run after the producer resolves it is what concludes it.
async function has_work(): Promise<boolean> {
	if ((await git_spawn.read(['diff', '--cached', '--name-only'])) !== '') return true

	return await git_checkpoint_reference.resolves(['rev-parse', '--verify', '--quiet', 'MERGE_HEAD'])
}

async function commit(what: string): Promise<void> {
	const message = git_checkpoint_tip.checkpoint_subject(what)

	await git_spawn.with_output('commit', ['-m', message], {
		environment: git_checkpoint_reference.NO_HOOKS,
		timeout_ms: SUITE_TIMEOUT_MS,
	})
}

// Committed first, `wip/<name>` taken in second, the ref moved last (`git-checkpoint-reference.ts`): the
// merge never meets uncommitted work, a conflict or a refused move leaves the work committed here, and
// the re-run commits the resolution, takes in what is still missing and moves the ref. A named `other`
// is taken in after `wip/<name>`, by the same merge; a conflict there stops it the same way.
async function checkpoint(name: string, what: string, other?: string): Promise<string> {
	await git_spawn.read(['add', '-A'])
	await git_checkpoint_markers.refuse_unresolved()
	if (await has_work()) await commit(what)
	await git_checkpoint_reference.take_in(name)
	if (other !== undefined) await git_checkpoint_reference.take_in_other(name, other)
	await git_checkpoint_reference.advance(name)

	return await git_spawn.read(['rev-parse', '--short', 'HEAD'])
}

function failed(reason: string): number {
	console.error(`josh git:checkpoint: ${reason}`)

	return FAILURE_EXIT_CODE
}

async function committed(name: string, what: string, other?: string): Promise<number> {
	try {
		console.info(`josh git:checkpoint: wip/${name} → ${await checkpoint(name, what, other)}`)

		return SUCCESS_EXIT_CODE
	} catch (error) {
		return failed(error_text.message_of(error))
	}
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	if (!is_usage(argv)) {
		console.error(USAGE)

		return USAGE_ERROR_EXIT_CODE
	}

	const [name = '', what = '', , other] = argv
	const problem = await refusal()

	return problem === undefined ? await committed(name, what, other) : failed(problem)
}

const git_checkpoint = { run, is_name, refusal }

export { git_checkpoint }
