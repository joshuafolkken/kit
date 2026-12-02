// joshuafolkken/kit#9304: the unfinished `wip/<name>` branches the consultation session holds when it hands
// a `new` line to a child, each with the open Issue that takes it in — handed down so the child's
// `issue:file` files its Issue blocked by them (`issue-held-wip.ts`). A branch is held while its tip is
// not on `origin/main`; the one `--wip` names is the new Issue's own to take in, so it never holds it.
// The checkout's local `wip/*` refs are the session's: `git:checkpoint` is the only writer of them.

import { git_gh_issue_list, MAX_SCANNED } from '#scripts/gh/git-gh-issue-list'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_spawn } from '#scripts/git/git-spawn'
import { issue_body_adopt_branch } from '#scripts/issue/issue-body-adopt-branch'
import { issue_held_wip, type HeldWip } from '#scripts/issue/issue-held-wip'
import { json_value } from '#scripts/lib/json-value'
import { run_handoff_wip } from './run-handoff-wip'

const LANDED_BASE = 'origin/main'
const WIP_REFS = 'refs/heads/wip/'
const REF_FORMAT = '--format=%(refname:short) %(objectname)'
const NEWLINE = '\n'
const FIELD_SEPARATOR = ' '

interface LocalBranch {
	branch: string
	sha: string
}

interface HeldPorts {
	// Every local `wip/*` branch with its tip.
	list_branches: () => Promise<ReadonlyArray<LocalBranch>>
	is_landed: (sha: string) => Promise<boolean>
	// The open Issue whose adopt row names the branch, or `undefined`.
	taker_of: (branch: string) => Promise<string | undefined>
}

// The hand-off as the hold reads it.
interface HeldHandoff {
	wip?: string | undefined
	line: string
}

function branch_of(text: string): LocalBranch | undefined {
	const [branch, sha] = text.trim().split(FIELD_SEPARATOR)

	return branch === undefined || sha === undefined ? undefined : { branch, sha }
}

async function list_branches(): Promise<ReadonlyArray<LocalBranch>> {
	const text = await git_spawn.read(['for-each-ref', REF_FORMAT, WIP_REFS])

	return text.split(NEWLINE).flatMap((line) => branch_of(line) ?? [])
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
	const rows = json_value.parse_array(outcome.json ?? '') ?? []

	return rows.map((row) => number_of(row, branch)).find((issue) => issue !== undefined)
}

const LIVE_PORTS: HeldPorts = { list_branches, is_landed, taker_of }

async function unlanded(handoff: HeldHandoff, ports: HeldPorts): Promise<ReadonlyArray<string>> {
	const branches = await ports.list_branches()
	const own = branches.filter((entry) => entry.branch !== handoff.wip)
	const landed = await Promise.all(own.map(async (entry) => await ports.is_landed(entry.sha)))

	return own.filter((_entry, index) => landed[index] !== true).map((entry) => entry.branch)
}

async function held_of(branch: string, ports: HeldPorts): Promise<HeldWip> {
	const taker = await ports.taker_of(branch)

	return taker === undefined ? { branch } : { branch, taker }
}

// The child's extra environment: the held branches on a `new` line, none otherwise.
async function environment_of(
	handoff: HeldHandoff,
	ports: HeldPorts = LIVE_PORTS,
): Promise<Readonly<Record<string, string>>> {
	if (!run_handoff_wip.is_new_line(handoff.line)) return {}
	const branches = await unlanded(handoff, ports)
	const held = await Promise.all(branches.map(async (branch) => await held_of(branch, ports)))

	if (held.length === 0) return {}

	return { [issue_held_wip.ENVIRONMENT_KEY]: issue_held_wip.to_environment(held) }
}

const run_handoff_held_wip = { environment_of }

export type { HeldPorts }
export { run_handoff_held_wip }
