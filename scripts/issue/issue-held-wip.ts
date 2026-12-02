// joshuafolkken/kit#9304: the unfinished `wip/<name>` branches a consultation session holds when it hands
// `kickoff new` (or another `new` line) to a child, each with the open Issue that takes it in. A filing
// that touches the same files as an unlanded branch must wait for it, so the Issue is never left for
// the child's judgement or a hand-set `blocked-by`: `run:handoff` hands the branches down in
// `JOSH_HANDOFF_HELD_WIP` (`run-handoff-held-wip.ts`), and `issue:file` creates the Issue without
// `auto-ok`, records it blocked by each taker, and puts `auto-ok` back only once every branch has a
// taker and every relation is recorded — so no backlog poll ever sees the Issue opted in and unblocked.
// A branch no open Issue takes in withholds `auto-ok`. `run:add` never files through here.

import { epic_blocked_by } from '#scripts/epic/epic-blocked-by'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { github_issue_url } from '#scripts/gh/github-issue-url'
import { issue_body_adopt_branch } from '#scripts/issue/issue-body-adopt-branch'
import { error_text } from '#scripts/lib/error-message'
import { issue_file } from './issue-file'
import type { Filing } from './issue-file-pass'
import { AUTO_OK_LABEL, has_label_name } from './issue-labels'
import { session_cite } from './session-cite'

const ENVIRONMENT_KEY = 'JOSH_HANDOFF_HELD_WIP'
const ENTRY_SEPARATOR = ' '
const TAKER_SEPARATOR = '#'
const NOT_RECORDED_NOTE = 'auto-ok: not applied — a held wip blocker was not recorded'

interface HeldWip {
	branch: string
	// The open Issue whose adopt row names the branch; `undefined` when none does.
	taker?: string | undefined
}

interface SettlePorts {
	record: (issue: string, prerequisite: string) => Promise<string>
	add_label: (issue: string, label: string) => Promise<boolean>
	write: (line: string) => void
}

const LIVE_PORTS: SettlePorts = {
	record: async (issue, prerequisite) =>
		await epic_blocked_by.record({ issue, prerequisite, is_relation_only: true }),
	add_label: git_gh_issue_write.issue_add_label,
	write: (line) => {
		console.info(line)
	},
}

function entry_of(held: HeldWip): string {
	return held.taker === undefined ? held.branch : `${held.branch}${TAKER_SEPARATOR}${held.taker}`
}

function to_environment(held: ReadonlyArray<HeldWip>): string {
	return held.map((entry) => entry_of(entry)).join(ENTRY_SEPARATOR)
}

function held_of(entry: string): HeldWip {
	const [branch = '', taker] = entry.split(TAKER_SEPARATOR)

	return taker === undefined || taker === '' ? { branch } : { branch, taker }
}

// The branches handed down; `[]` without the variable.
function from_environment(value = process.env[ENVIRONMENT_KEY]): ReadonlyArray<HeldWip> {
	const entries = (value ?? '').split(ENTRY_SEPARATOR).filter((entry) => entry !== '')

	return entries.map((entry) => held_of(entry))
}

// The labels the create call carries: `auto-ok` held back while any branch is held.
function creation_labels(
	labels: ReadonlyArray<string>,
	held: ReadonlyArray<HeldWip>,
): ReadonlyArray<string> {
	if (held.length === 0) return labels

	return labels.filter((label) => !has_label_name([label], AUTO_OK_LABEL))
}

// Whether the relation to `taker` is on the Issue; a failure is reported, never thrown.
async function is_recorded(issue: string, taker: string, ports: SettlePorts): Promise<boolean> {
	try {
		const result = await ports.record(issue, taker)

		ports.write(
			`held wip: ${session_cite.issue(issue)} blocked by ${session_cite.issue(taker)}: ${result}`,
		)

		return true
	} catch (error) {
		ports.write(
			`⚠ held wip: ${session_cite.issue(issue)} is filed but not blocked by ${session_cite.issue(taker)}: ${error_text.message_of(error)}`,
		)

		return false
	}
}

async function recorded_all(
	issue: string,
	held: ReadonlyArray<HeldWip>,
	ports: SettlePorts,
): Promise<boolean> {
	const takers = [...new Set(held.flatMap((entry) => entry.taker ?? []))]
	const answers: Array<boolean> = []

	for (const taker of takers) {
		// eslint-disable-next-line no-await-in-loop -- each record may rewrite the same epic declaration
		answers.push(await is_recorded(issue, taker, ports))
	}

	return answers.every(Boolean)
}

function orphan_note(held: ReadonlyArray<HeldWip>): string | undefined {
	const orphans = held.filter((entry) => entry.taker === undefined).map((entry) => entry.branch)

	if (orphans.length === 0) return undefined

	return `auto-ok: not applied — ${orphans.join(', ')} is unfinished and no open Issue takes it in`
}

// Why `auto-ok` is withheld — a branch no Issue takes in, then a blocker not recorded; `undefined` if not.
function withheld_note(held: ReadonlyArray<HeldWip>, is_recorded_all: boolean): string | undefined {
	return orphan_note(held) ?? (is_recorded_all ? undefined : NOT_RECORDED_NOTE)
}

function added_line(issue: string, is_added: boolean): string {
	if (is_added) return 'auto-ok: applied — after every held wip blocker was recorded'

	return `⚠ held wip: ${session_cite.issue(issue)} is blocked, but \`${AUTO_OK_LABEL}\` was not added`
}

// Whether `auto-ok` may go on `issue` under the held branches: each taker recorded as a blocker, and
// every branch has one. Writes why not. Read at the create and again when a refused hand-off releases
// the Issue (`run-handoff-release.ts`).
async function permits_auto_ok(
	issue: string,
	held: ReadonlyArray<HeldWip>,
	ports: SettlePorts = LIVE_PORTS,
): Promise<boolean> {
	if (held.length === 0) return true
	const note = withheld_note(held, await recorded_all(issue, held, ports))

	if (note !== undefined) ports.write(note)

	return note === undefined
}

// After the create: `auto-ok` restored when the pass decided it and `permits_auto_ok` allows it.
async function settle(
	issue: string,
	labels: ReadonlyArray<string>,
	held: ReadonlyArray<HeldWip>,
	ports: SettlePorts = LIVE_PORTS,
): Promise<void> {
	if (held.length === 0) return
	const is_permitted = await permits_auto_ok(issue, held, ports)

	if (!is_permitted || !has_label_name(labels, AUTO_OK_LABEL)) return

	ports.write(added_line(issue, await ports.add_label(issue, AUTO_OK_LABEL)))
}

type Create = (filing: Filing, labels: ReadonlyArray<string>) => Promise<string | undefined>

// The branches `filing` waits on: the hand-off's own filing into the session's repository only.
function held_for(filing: Filing): ReadonlyArray<HeldWip> {
	if (!issue_file.is_same_repository(filing.target, filing.current)) return []

	return issue_body_adopt_branch.is_side_filing(filing.args) ? [] : from_environment()
}

// `issue:file`'s create under the held branches: `auto-ok` withheld, then settled. Only the hand-off's
// own filing into the session's repository waits on them — never a follow-up or a split child.
async function created(
	filing: Filing,
	labels: ReadonlyArray<string>,
	create: Create,
	ports: SettlePorts = LIVE_PORTS,
): Promise<string | undefined> {
	const held = held_for(filing)
	const url = await create(filing, creation_labels(labels, held))
	const issue = github_issue_url.parse(url)?.issue_number

	if (issue !== undefined) await settle(issue, labels, held, ports)

	return url
}

const issue_held_wip = {
	ENVIRONMENT_KEY,
	created,
	creation_labels,
	from_environment,
	permits_auto_ok,
	settle,
	to_environment,
}

export type { HeldWip, SettlePorts }
export { issue_held_wip }
