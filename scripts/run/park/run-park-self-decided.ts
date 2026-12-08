import { backlog_drive_parent_act } from '#scripts/backlog/backlog-drive-parent-act'
import { session_cite } from '#scripts/issue/session-cite'
import { run_park_body } from './run-park-body'

// **A park the child may decide itself is refused at the door** (joshuafolkken/kit#9588): a recommended
// tier A option needing no permission is what the parent adopts unasked (`run_park_body.auto_pick`), so
// parking it only buys a park → adopt → relaunch round trip. The child records `Auto-decided` and
// continues, the same exit as a question the Issue already answers (`run-park-answered.ts`).
// A parent permission, a tier C option and a park recommending nothing stay parks: `auto_pick` is
// `undefined` for them.

const NO_WRITE = 'Nothing was labelled, commented, recorded or released.'

// How a refused park continues: the decision goes on the Issue, then the run goes on.
function continue_line(issue_number: string): string {
	return `record \`Auto-decided: <choice> over <alt> because <reason>\` on the Issue with \`pnpm josh issue:comment ${issue_number} --body-file <path>\`, then continue the run. ${NO_WRITE}`
}

// A tier A pick whose next action is the parent's own act (`josh latest`, a `--blocked-by` wait, …) is
// still the parent's to carry out, so it parks (`backlog_drive_parent_act.pick`).
function self_pick(body: string): number | undefined {
	if (backlog_drive_parent_act.pick(body) !== undefined) return undefined

	return run_park_body.auto_pick(body)
}

function is_refused(issue_number: string, body: string): boolean {
	const pick = self_pick(body)

	if (pick === undefined) return false

	console.error(
		[
			`Park refused: option ${String(pick)} is recommended, tier A and needs no permission, so ${session_cite.issue(issue_number)} decides it without a person.`,
			`Decide it here: ${continue_line(issue_number)}`,
		].join('\n'),
	)

	return true
}

const run_park_self_decided = { NO_WRITE, continue_line, is_refused }

export { run_park_self_decided }
