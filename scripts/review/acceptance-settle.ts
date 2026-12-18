import { readFile, writeFile } from 'node:fs/promises'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { run_ship_body_draft } from '#scripts/run/ship/run-ship-body-draft'
import { run_ship_preflight } from '#scripts/run/ship/run-ship-preflight'
import { acceptance_map } from './acceptance-map'
import { acceptance_map_defer } from './acceptance-map-defer'

// **What `acceptance:check` settles before it asks**, so its first run passes where a step of the run
// would only copy what is already written: a criterion the ship body draft has no row for gets a pending
// row there, and an open criterion a met row claims is ticked on the Issue, as `josh issue:tick` would.
// Nothing is satisfied that was not claimed: a pending row still stops the ship and the merge, a
// deferral row still waits for `josh issue:defer`'s mark, and a stale row is left to the refusal.

interface Settled {
	// The body the next ship delivers, read after the draft was filled.
	body: string | undefined
	lines: ReadonlyArray<string>
}

async function issue_body_of(issue: string): Promise<string | undefined> {
	const read = await git_gh_command.issue_get_body_classified(issue)

	return read.kind === 'read' ? (read.text ?? '') : undefined
}

async function filled_draft(issue: string, issue_body: string): Promise<ReadonlyArray<string>> {
	const draft = await run_ship_body_draft.existing(issue)

	if (draft === undefined) return []
	const text = await readFile(draft, 'utf8')
	const filled = acceptance_map.with_missing_rows(text, issue_body)

	if (filled === text) return []
	await writeFile(draft, filled)

	return [`acceptance:check: pending rows added to ${draft} for the criteria it had no row for`]
}

async function ticked(
	issue: string,
	issue_body: string,
	body: string,
): Promise<ReadonlyArray<string>> {
	const criteria = acceptance_map.criteria_of(issue_body)
	const ids = acceptance_map_defer.met_open(criteria, acceptance_map.rows_of(body))

	if (ids.length === 0) return []
	await git_gh_command.issue_edit_body(issue, acceptance_map.tick(issue_body, ids))

	return [`acceptance:check: ticked on the Issue from their met rows: ${ids.join(', ')}`]
}

// An Issue that cannot be read settles nothing: the refusal that follows names it.
async function settle(issue: string): Promise<Settled> {
	const issue_body = await issue_body_of(issue)
	const filled = issue_body === undefined ? [] : await filled_draft(issue, issue_body)
	const body = await run_ship_preflight.body_text(undefined)
	const ticks =
		issue_body === undefined || body === undefined ? [] : await ticked(issue, issue_body, body)

	return { body, lines: [...filled, ...ticks] }
}

const acceptance_settle = { settle }

export type { Settled }
export { acceptance_settle }
