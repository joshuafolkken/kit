import { run_park_body } from '#scripts/run/park/run-park-body'
import { run_park_permission } from '#scripts/run/park/run-park-permission'

// The parent's acts `backlog:drive` carries out itself on a park recommending one
// (joshuafolkken/kit#9443): the recommended option is tier A or B, its permission is the parent's
// with the command in its note, and the command is one listed here. Any other park — tier C, a person's
// permission, no recommendation, a command off this list — stays a person's. The act is read from the
// permission line alone, never guessed from the option's prose. Procedure: `backlogrun-park.md` →
// "A park the driver decides".
type ParentAct = { kind: 'latest' } | { kind: 'blocked-by'; blocker: string }

// A wait on the Issue already carrying the park's cause; that Issue's merge requeues this one
// (`backlog-drive-retry.ts`).
const BLOCKED_BY = /backlog:triage --apply #?\d+ --blocked-by #?(\d+)/u

function act_of(permission: string): ParentAct | undefined {
	if (permission.includes(run_park_permission.LATEST_COMMAND)) return { kind: 'latest' }
	const blocker = BLOCKED_BY.exec(permission)?.[1]

	return blocker === undefined ? undefined : { kind: 'blocked-by', blocker }
}

// The listed act a schema-conforming park recommends; `adoptable_pick` already refuses no
// recommendation and a tier C option.
function pick(park: string): ParentAct | undefined {
	if (
		run_park_body.problem_of(park) !== undefined ||
		run_park_body.adoptable_pick(park) === undefined
	) {
		return undefined
	}

	const permission = run_park_body.parent_pick_permission(park)

	return permission === undefined ? undefined : act_of(permission)
}

const backlog_drive_parent_act = { pick }

export type { ParentAct }
export { backlog_drive_parent_act }
