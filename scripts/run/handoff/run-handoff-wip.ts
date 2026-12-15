// `run:handoff --wip <name>` (joshuafolkken/kit#9148): the named `wip/<name>` branch resolved to its commit
// here, so the adopt row carries the code's sha, never one copied from prose. Where the row goes follows
// the line: on `new` the child's `issue:file` writes it from the handed-down environment; on one `#N`
// (an Issue the consultation already filed) it is written into #N's body before the child starts. Any
// other line, or a branch naming no commit, is refused before any child starts. A `new` line without
// `--wip` whose brief names an unlanded `wip/<name>` outside a code fence, and not under `--held`, is
// refused too: the filed Issue would lack the adopt row its landing needs.

import { git_gh_issue_read } from '#scripts/gh/git-gh-issue-read'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { git_spawn } from '#scripts/git/git-spawn'
import { issue_body_adopt_branch, type AdoptBranch } from '#scripts/issue/issue-body-adopt-branch'
import { issue_cite } from '#scripts/issue/issue-cite'
import { markdown_section } from '#scripts/issue/markdown-section'
import { error_text } from '#scripts/lib/error-message'
import type { LaunchRequest } from '#scripts/run/detached-launch'

const COMMIT_PEEL = '^{commit}'
const NEW_TARGET = /^\S+ new(?: |$)/u
const ISSUE_TARGET = /^\S+ #(?<issue>[1-9]\d*)$/u
const TARGET_NOTE = '--wip needs `new` or one #N on the line'
const WIP_PREFIX = 'wip/'
const WIP_MENTION = /(?<![\w-])wip\/[\w-]+(?:[./][\w-]+)*/gu

type WipEnvironment = { environment: Readonly<Record<string, string>> } | { problem: string }

type WipTarget = { kind: 'new' } | { kind: 'issue'; issue: string } | { kind: 'refused' }

// The hand-off as `--wip` reads it: the branch and the line the child is started with.
interface WipHandoff {
	wip?: string | undefined
	held?: ReadonlyArray<string> | undefined
	line: string
	// The brief the child is handed, read for the `wip/<name>` branches it names.
	brief?: string | undefined
}

interface WipPorts {
	// The commit `reference` names, or `undefined` when it names none.
	resolve: (reference: string) => Promise<string | undefined>
	// Writes `row` into the Issue's body; the problem when it could not, `undefined` once it is there.
	write_row: (issue: string, row: AdoptBranch) => Promise<string | undefined>
	// Whether the commit `sha` is on `origin/main`.
	is_landed: (sha: string) => Promise<boolean>
	// `--held`'s branches with their takers, merged into every successful environment; a refusal stops it.
	held?: () => Promise<WipEnvironment>
}

// The commit `reference` names, or `undefined` when it names none.
async function resolve_commit(reference: string): Promise<string | undefined> {
	try {
		return await git_spawn.read(['rev-parse', '--verify', '--quiet', `${reference}${COMMIT_PEEL}`])
	} catch {
		return undefined
	}
}

// Where the row goes, from the tokens after the line's keyword: `new`, or exactly one `#N`.
function target_of(line: string): WipTarget {
	if (NEW_TARGET.test(line)) return { kind: 'new' }

	const issue = ISSUE_TARGET.exec(line)?.groups?.['issue']

	return issue === undefined ? { kind: 'refused' } : { kind: 'issue', issue }
}

// `body` written to `issue`; the problem when the write failed.
async function edited(issue: string, body: string): Promise<string | undefined> {
	try {
		await git_gh_issue_write.issue_edit_body(issue, body)

		return undefined
	} catch (error: unknown) {
		const cited = issue_cite.plain_for('terminal', issue)

		return `could not write ${cited}'s body: ${error_text.message_of(error)}`
	}
}

type RowCompose = (body: string, row: AdoptBranch) => { body: string } | { problem: string }

// `row` written into `issue`'s live body by `compose`; the body is edited only when the row changes it.
async function composed_row(
	issue: string,
	row: AdoptBranch,
	compose: RowCompose,
): Promise<string | undefined> {
	const fetched = await git_gh_issue_read.issue_get_body_classified(issue)

	if (fetched.kind !== 'read') {
		return `could not read ${issue_cite.plain_for('terminal', issue)}'s body (${fetched.kind})`
	}

	const body = fetched.text ?? ''
	const written = compose(body, row)

	if ('problem' in written) return written.problem

	return written.body === body ? undefined : await edited(issue, written.body)
}

// `row` added to `issue`'s body; a problem when the body names another row.
async function write_row(issue: string, row: AdoptBranch): Promise<string | undefined> {
	return await composed_row(issue, row, issue_body_adopt_branch.with_row)
}

// `row` replacing `issue`'s present row, or added when it has none (`issue:wip`, joshuafolkken/kit#9153).
async function rewrite_row(issue: string, row: AdoptBranch): Promise<string | undefined> {
	return await composed_row(issue, row, issue_body_adopt_branch.with_rewritten_row)
}

async function placed(
	row: AdoptBranch,
	target: WipTarget,
	ports: WipPorts,
): Promise<WipEnvironment> {
	if (target.kind === 'new') {
		const value = issue_body_adopt_branch.to_environment(row)

		return { environment: { [issue_body_adopt_branch.ENVIRONMENT_KEY]: value } }
	}

	const issue = target.kind === 'issue' ? target.issue : ''
	const problem = await ports.write_row(issue, row)

	return problem === undefined ? { environment: {} } : { problem: `--wip: ${problem}` }
}

// The distinct `wip/<name>` branches the brief names outside a code fence.
function named_branches(brief: string): ReadonlyArray<string> {
	const lines = markdown_section.unfenced_lines(brief)

	return [...new Set(lines.flatMap((line) => line.match(WIP_MENTION) ?? []))]
}

function unflagged_note(branch: string): string {
	const name = branch.slice(WIP_PREFIX.length)
	const exits = `pass \`--wip ${name}\` to take it in, or \`--held ${name}\` to wait on it`

	return `the brief names ${branch}, not landed, without --wip or --held: ${exits} (fence a passing mention)`
}

// Whether `branch` names a commit not on `origin/main` that `--held` does not name.
async function is_unflagged(
	branch: string,
	held: ReadonlyArray<string>,
	ports: WipPorts,
): Promise<boolean> {
	if (held.includes(branch)) return false
	const sha = await ports.resolve(branch)

	return sha !== undefined && !(await ports.is_landed(sha))
}

// A `new` line without `--wip`: refused when its brief names an unlanded branch neither flag carries.
async function unflagged_environment(
	handoff: WipHandoff,
	ports: WipPorts,
): Promise<WipEnvironment> {
	if (handoff.brief === undefined || target_of(handoff.line).kind !== 'new') {
		return { environment: {} }
	}

	const branches = named_branches(handoff.brief)
	const held = handoff.held ?? []
	const unflagged = await Promise.all(
		branches.map(async (branch) => await is_unflagged(branch, held, ports)),
	)
	const branch = branches.find((_entry, index) => unflagged[index])

	return branch === undefined ? { environment: {} } : { problem: unflagged_note(branch) }
}

// `--wip`'s environment: the brief's check without `--wip`, the resolved row on `new`, none once the row
// is written into the named Issue.
async function row_environment_of(handoff: WipHandoff, ports: WipPorts): Promise<WipEnvironment> {
	const branch = handoff.wip

	if (branch === undefined) return await unflagged_environment(handoff, ports)

	const target = target_of(handoff.line)

	if (target.kind === 'refused') return { problem: TARGET_NOTE }

	const sha = await ports.resolve(branch)

	if (sha === undefined) return { problem: `--wip: no branch ${branch} in this repository` }

	return await placed({ branch, sha }, target, ports)
}

// The child's extra environment: `--held`'s branches (`run-handoff-held-wip.ts`), read first so a refused
// `--held` writes no `--wip` row into an Issue, then `--wip`'s row.
async function environment_of(handoff: WipHandoff, ports: WipPorts): Promise<WipEnvironment> {
	const held = ports.held === undefined ? { environment: {} } : await ports.held()

	if ('problem' in held) return held

	const row = await row_environment_of(handoff, ports)

	if ('problem' in row) return row

	return { environment: { ...row.environment, ...held.environment } }
}

function with_environment(
	request: LaunchRequest,
	environment: Readonly<Record<string, string>>,
): LaunchRequest {
	return { ...request, env: { ...request.env, ...environment } }
}

// Whether the line files a new Issue (`<keyword> new …`).
function is_new_line(line: string): boolean {
	return target_of(line).kind === 'new'
}

const run_handoff_wip = {
	environment_of,
	is_new_line,
	resolve_commit,
	rewrite_row,
	with_environment,
	write_row,
}

export type { WipEnvironment }
export { run_handoff_wip }
