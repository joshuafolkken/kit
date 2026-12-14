// joshuafolkken/kit#9304: the unfinished `wip/<name>` branches `run:handoff --held` names on a `new` line,
// each with the open Issue that takes it in — handed down so the child's `issue:file` files its Issue
// blocked by them (`issue-held-wip.ts`). A branch is held while its tip is not on `origin/main`. Only the
// named branches are read: local `wip/*` refs are shared by every worktree and never pruned, so no ref
// tells this session's branches apart.

import { git_gh_issue_list, MAX_SCANNED } from '#scripts/gh/git-gh-issue-list'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { issue_body_adopt_branch } from '#scripts/issue/issue-body-adopt-branch'
import { issue_held_wip, type HeldWip } from '#scripts/issue/issue-held-wip'
import { error_text } from '#scripts/lib/error-message'
import { json_value } from '#scripts/lib/json-value'
import { run_handoff_wip, type WipEnvironment } from './run-handoff-wip'

const LANDED_BASE = 'origin/main'
const REMOTE_PREFIX = 'origin/'
const HELD_FLAG = '--held'
const NEW_NOTE = `${HELD_FLAG} needs \`new\` on the line`

interface LocalBranch {
	branch: string
	sha: string
}

interface HeldPorts {
	// The commit `reference` names, or `undefined` when it names none.
	resolve: (reference: string) => Promise<string | undefined>
	is_landed: (sha: string) => Promise<boolean>
	// The open Issue whose adopt row names the branch, or `undefined`; throws when the listing failed.
	taker_of: (branch: string) => Promise<string | undefined>
	// One line on stderr.
	note: (text: string) => void
}

// The hand-off as the hold reads it.
interface HeldHandoff {
	held?: ReadonlyArray<string> | undefined
	line: string
}

async function is_landed(sha: string): Promise<boolean> {
	return await git_ancestor.is_ancestor(sha, LANDED_BASE)
}

function number_of(row: unknown, branch: string): string | undefined {
	if (!json_value.is_record(row) || typeof row['body'] !== 'string') return undefined
	const read = issue_body_adopt_branch.read(row['body'])

	return read.kind === 'row' && read.row.branch === branch ? String(row['number']) : undefined
}

async function taker_of(branch: string): Promise<string | undefined> {
	const outcome = await git_gh_issue_list.issue_list({
		json_fields: 'number,body',
		limit: MAX_SCANNED,
		body_term: branch,
	})

	if (outcome.json === undefined) throw new Error(outcome.error ?? 'the issue listing failed')
	const rows = json_value.parse_array(outcome.json) ?? []

	return rows.map((row) => number_of(row, branch)).find((issue) => issue !== undefined)
}

function note_to_stderr(text: string): void {
	console.error(`run:handoff: ${text}`)
}

const LIVE_PORTS: HeldPorts = {
	resolve: run_handoff_wip.resolve_commit,
	is_landed,
	taker_of,
	note: note_to_stderr,
}

// The branch with its taker while its tip is not on `origin/main`; `undefined` once it has landed.
async function held_of(entry: LocalBranch, ports: HeldPorts): Promise<HeldWip | undefined> {
	if (await ports.is_landed(entry.sha)) return undefined
	const taker = await ports.taker_of(entry.branch)

	return taker === undefined ? { branch: entry.branch } : { branch: entry.branch, taker }
}

function environment_from(held: ReadonlyArray<HeldWip>): WipEnvironment {
	if (held.length === 0) return { environment: {} }

	return { environment: { [issue_held_wip.ENVIRONMENT_KEY]: issue_held_wip.to_environment(held) } }
}

// A listing that failed refuses the hand-off: reading it as "no taker" would misname the cause.
async function held_environment(
	branches: ReadonlyArray<LocalBranch>,
	ports: HeldPorts,
): Promise<WipEnvironment> {
	try {
		const held = await Promise.all(branches.map(async (entry) => await held_of(entry, ports)))

		return environment_from(held.filter((entry) => entry !== undefined))
	} catch (error) {
		return {
			problem: `${HELD_FLAG}: could not read the Issues taking it in: ${error_text.message_of(error)}`,
		}
	}
}

// The branch's tip, local first, then on origin; `undefined` when neither ref names a commit.
async function tip_of(branch: string, ports: HeldPorts): Promise<string | undefined> {
	return (await ports.resolve(branch)) ?? (await ports.resolve(`${REMOTE_PREFIX}${branch}`))
}

function dropped_note(branch: string): string {
	return `${HELD_FLAG}: dropped ${branch}: no branch carries it (landed and cleaned up after merge, or misspelled)`
}

// The named branches' environment. A name no ref resolves is dropped like a landed branch, with a note:
// the post-merge cleanup (`run-merge-cleanup.ts`) deletes a landed wip branch locally and on origin.
async function named_environment(
	names: ReadonlyArray<string>,
	ports: HeldPorts,
): Promise<WipEnvironment> {
	const shas = await Promise.all(names.map(async (branch) => await tip_of(branch, ports)))
	const branches = names.flatMap((branch, index): ReadonlyArray<LocalBranch> => {
		const sha = shas[index]

		if (sha !== undefined) return [{ branch, sha }]
		ports.note(dropped_note(branch))

		return []
	})

	return await held_environment(branches, ports)
}

// The child's extra environment: the unlanded named branches with their takers; none without `--held`.
// `--held` on a line that files no new Issue is refused before any child.
async function environment_of(
	handoff: HeldHandoff,
	ports: HeldPorts = LIVE_PORTS,
): Promise<WipEnvironment> {
	const names = handoff.held ?? []

	if (names.length === 0) return { environment: {} }

	if (!run_handoff_wip.is_new_line(handoff.line)) return { problem: NEW_NOTE }

	return await named_environment(names, ports)
}

const run_handoff_held_wip = { environment_of }

export type { HeldPorts }
export { run_handoff_held_wip }
