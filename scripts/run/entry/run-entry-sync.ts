import { git_command } from '#scripts/git/git-command'
import { git_worktree } from '#scripts/git/git-worktree'
import { issue_cite } from '#scripts/issue/issue-cite'
import { josh_command, type JoshResult } from '#scripts/josh/josh-run'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { error_text } from '#scripts/lib/error-message'
import { run_preflight } from '#scripts/run/preflight/run-preflight'
import { run_entry_branch } from './run-entry-branch'

// The tree sync every entry runs before its reads — `#N` (joshuafolkken/kit#5943) and `new`
// (`--adopt`, joshuafolkken/kit#5747) — so no run issues it as commands of its own: pre-existing changes
// are set aside (`stash:push`), the tree is synchronized — a primary checkout by `main:sync`, a linked
// one by `main:merge` — and the changes come back (`stash:pop`). A dispatched lane child runs only
// `main:merge`, without a stash (`chain-rule.md` → "never stash around the merge"), and only when its
// tree is behind `origin/<default>`: a lane relaunched from a park would otherwise rerun its chain on
// the tree a red main fixed since (joshuafolkken/kit#9323). A fresh lane is level and runs nothing.
//
// **A failed step stops the entry with the stash kept**, the report and the Telegram naming the stash,
// rather than popping onto a tree a failed merge left half-done. The message carries the issue number,
// so a stash an earlier entry kept never makes a later entry's pop answer `ambiguous`.

const STASH_PUSH = 'stash:push'
const STASH_POP = 'stash:pop'
const MAIN_SYNC = 'main:sync'
const MAIN_MERGE = 'main:merge'
const FETCH_STEP = 'git fetch origin'
const STASHED_VERDICT = 'stashed'
const POPPED_VERDICT = 'popped'
const CONFLICTED_VERDICT = 'conflicted'
const SUCCESS_EXIT_CODE = 0
const NEWLINE = '\n'
const should_forward_stderr = true

const SYNC_REASON = 'the working tree could not be synchronized — see the run:entry output'
const NOTHING_STASHED = 'nothing was stashed'
const LATER_PREFIX = 'Leave the Issue for a later session'

// A stop `run:entry` reports and notifies: the note standing in for the report body, and the reason,
// recommendation and alternatives its `confirmation` Telegram carries.
interface EntryStop {
	report: string
	notice: { reason: string; recommended?: string; alternatives?: Array<string> }
}

interface SyncEntry {
	issue_number: string
	command: string
	is_adopt: boolean
}

// What a failed step left: the step, the report's note on the tree, and the Telegram's two choices.
interface StopText {
	failed: string
	kept: string
	recommended: string
	later: string
}

function stash_message({ command, issue_number, is_adopt }: SyncEntry): string {
	const entry = is_adopt ? `${command} new` : command

	return `${entry} ${issue_cite.plain_for('program', issue_number)}: pre-existing changes`
}

function verdict_of(result: JoshResult): string {
	return result.out.split(NEWLINE)[0] ?? ''
}

async function step(argv: ReadonlyArray<string>): Promise<JoshResult> {
	return await josh_command.josh_run(argv, { should_forward_stderr })
}

// **A primary checkout on the issue's own branch merges, too** (joshuafolkken/kit#7543): the hold was
// taken there to resume a returned pull request, and `main:sync` would check out the default branch
// under it, so the fix would land on main instead of the pull request's branch.
async function is_merged_in_place(issue_number: string): Promise<boolean> {
	if (await git_worktree.is_linked()) return true

	return run_preflight.is_issue_branch(await git_command.branch(), issue_number)
}

async function sync_command(issue_number: string): Promise<string> {
	return (await is_merged_in_place(issue_number)) ? MAIN_MERGE : MAIN_SYNC
}

function stopped({ failed, kept, recommended, later }: StopText): EntryStop {
	return {
		report: `(\`${failed}\` failed — see its output above; ${kept})`,
		notice: { reason: SYNC_REASON, recommended, alternatives: [`${LATER_PREFIX} — ${later}`] },
	}
}

function unstashed(failed: string, nothing: string): EntryStop {
	const recommended = 'Put the tree right, then rerun the entry'

	return stopped({ failed, kept: nothing, recommended, later: nothing })
}

function stash_kept(failed: string, message: string): EntryStop {
	return stopped({
		failed,
		kept: `the stash "${message}" is kept — pop it with \`pnpm josh stash:pop "${message}"\` once the tree is right`,
		recommended: `Put the tree right, pop the stash "${message}", then rerun the entry`,
		later: `the stash "${message}" is kept`,
	})
}

// A conflicted pop applied the changes, and git keeps the entry until the conflicts are resolved.
function pop_conflicted(message: string): EntryStop {
	return stopped({
		failed: STASH_POP,
		kept: `the changes are applied with conflicts and git kept the stash "${message}" — resolve the conflicts, then drop that entry`,
		recommended: `Resolve the conflicts, drop the kept stash "${message}", then rerun the entry`,
		later: `the conflicts and the stash "${message}" are left as they are`,
	})
}

// `ambiguous` / `no-match` popped nothing: the changes stay in whichever entry `git stash list` shows.
function pop_unmatched(message: string): EntryStop {
	return stopped({
		failed: STASH_POP,
		kept: `the stash "${message}" is kept — find it with \`git stash list\``,
		recommended: `Pop the stash "${message}" by its \`git stash list\` entry, then rerun the entry`,
		later: `the stash "${message}" is kept`,
	})
}

// The pop runs only after `stashed`; anything but `popped` stops the entry.
async function restore(message: string, is_stashed: boolean): Promise<EntryStop | undefined> {
	if (!is_stashed) return undefined

	const verdict = verdict_of(await step([STASH_POP, message]))

	if (verdict === POPPED_VERDICT) return undefined

	return verdict === CONFLICTED_VERDICT ? pop_conflicted(message) : pop_unmatched(message)
}

// After `main:sync` the checkout stands on the default branch; a restored tree moves to the issue's
// branch (joshuafolkken/kit#8983). `main:merge` already ran on the issue's branch or a linked worktree.
async function finish(
	issue_number: string,
	command: string,
	stop: EntryStop | undefined,
): Promise<EntryStop | undefined> {
	if (stop !== undefined || command !== MAIN_SYNC) return stop

	await run_entry_branch.switch_to_issue_branch(issue_number)

	return undefined
}

async function sync_tree(entry: SyncEntry): Promise<EntryStop | undefined> {
	const message = stash_message(entry)
	const pushed = await step([STASH_PUSH, message])

	if (pushed.code !== SUCCESS_EXIT_CODE) {
		return unstashed(STASH_PUSH, 'nothing was stashed or synchronized')
	}

	const is_stashed = verdict_of(pushed) === STASHED_VERDICT
	const command = await sync_command(entry.issue_number)
	const synced = await step([command])

	if (synced.code !== SUCCESS_EXIT_CODE) {
		return is_stashed ? stash_kept(command, message) : unstashed(command, NOTHING_STASHED)
	}

	return await finish(entry.issue_number, command, await restore(message, is_stashed))
}

async function is_behind_default(): Promise<boolean> {
	const default_branch = await git_command.get_default_branch()

	await git_command.fetch_branch(default_branch)

	return (await git_command.commit_count_beyond('HEAD', `origin/${default_branch}`)) > 0
}

// A failed fetch is a stop, not a throw, so the entry still releases its hold and notifies.
async function read_lag(): Promise<boolean | undefined> {
	try {
		return await is_behind_default()
	} catch (error) {
		console.error(error_text.message_of(error))

		return undefined
	}
}

// `main:merge`'s own guard refuses a merge that would touch uncommitted paths; the refusal is the stop.
async function sync_lane(): Promise<EntryStop | undefined> {
	const is_behind = await read_lag()

	if (is_behind === undefined) return unstashed(FETCH_STEP, NOTHING_STASHED)
	if (!is_behind) return undefined

	const merged = await step([MAIN_MERGE])

	return merged.code === SUCCESS_EXIT_CODE ? undefined : unstashed(MAIN_MERGE, NOTHING_STASHED)
}

// `undefined` once the tree is synchronized; else the stop.
async function sync(entry: SyncEntry): Promise<EntryStop | undefined> {
	if (lane_child_marker.is_child_of(process.cwd())) return await sync_lane()

	return await sync_tree(entry)
}

const run_entry_sync = {
	SYNC_REASON,
	sync,
}

export { run_entry_sync }
export type { EntryStop }
