import { issue_outcome } from '#scripts/issue/issue-outcome'
import { run_park_body } from '#scripts/run/park/run-park-body'
import { run_park_permission } from '#scripts/run/park/run-park-permission'

// The parent's acts `backlog:drive` carries out itself on a park recommending one
// (joshuafolkken/kit#9443): the recommended option is tier A or B, its permission is the parent's
// with the command in its note, and the command is a `driven` form of `run_park_permission.PARENT_FORMS`,
// read here. Any other park — tier C, a person's
// permission, no recommendation, a command off this list — stays a person's. The act is read from the
// picked option's permission line, or from the park's `josh:outcome` next action when that permission is
// the parent's or none (joshuafolkken/kit#9551), a review round excepted — never guessed from the
// option's prose. Procedure:
// `backlogrun-park.md` → "A park the driver decides".
type ParentAct =
	| { kind: 'latest' }
	| { kind: 'blocked-by'; blocker: string }
	| { kind: 'behavior-neutral'; paths: ReadonlyArray<string> }
	| { kind: 'review-round' }

const FORMS = run_park_permission.PARENT_FORMS
const ISSUE_PLACEHOLDER = '<N>'
const OTHER_PLACEHOLDER = '<M>'

// The pattern reading a form of the shared vocabulary (joshuafolkken/kit#9587): `<N>` matches an Issue
// number, `<M>` captures the other Issue's; the driven forms hold no other regex syntax. A comma list
// after `<M>` (`--blocked-by 5,6`, joshuafolkken/kit#10062) is no match, so a person decides that park.
function pattern_of(form: { command: string; args: string }): RegExp {
	const source = `${form.command}${form.args}`
		.replace(ISSUE_PLACEHOLDER, String.raw`#?\d+`)
		.replace(OTHER_PLACEHOLDER, String.raw`#?(\d+)(?!\d|\s*,)`)

	return new RegExp(source, 'u')
}

// A wait on the Issue already carrying the park's cause; that Issue's merge requeues this one
// (`backlog-drive-retry.ts`).
const BLOCKED_BY = pattern_of(FORMS.blocked)
// One more final review round once the spent one no longer covers the run (`run-ship-whole-round.ts`):
// the decision's own `run:park --clear` grants it, and the driver decides one park per Issue, so the
// round cap grows by one at most without a person.
const REVIEW_ROUND = pattern_of(FORMS.review)
const REVIEW_KIND = 'review-round'
// A change no behavior depends on (joshuafolkken/kit#9485): the paths after the command, each checked
// by its shape — a test, a type declaration or a document. A path off these shapes leaves the park to
// a person, so a note naming no path is never taken.
const NEUTRAL = new RegExp(`${FORMS.neutral.command}([^）)]*)`, 'u')
const NEUTRAL_PATH = /(?:\.(?:test|spec)\.[cm]?[jt]sx?|\.d\.[cm]?ts|\.md)$/u
// A document an agent follows steers its behavior, so it is no behavior-neutral path.
const AGENT_INSTRUCTION = /(?:^|\/)(?:\.claude\/|prompts\/|(?:CLAUDE|AGENTS)\.md$)/u
const PATH_SEPARATOR = /[\s,、]+/u

function is_neutral_path(path: string): boolean {
	return NEUTRAL_PATH.test(path) && !AGENT_INSTRUCTION.test(path)
}

function listed_paths(permission: string): ReadonlyArray<string> {
	const listed = NEUTRAL.exec(permission)?.[1] ?? ''

	return listed.split(PATH_SEPARATOR).filter((path) => path !== '')
}

function neutral_of(permission: string): ParentAct | undefined {
	const paths = listed_paths(permission)

	return paths.length > 0 && paths.every((path) => is_neutral_path(path))
		? { kind: 'behavior-neutral', paths }
		: undefined
}

function blocked_of(note: string): ParentAct | undefined {
	const blocker = BLOCKED_BY.exec(note)?.[1]

	return blocker === undefined ? undefined : { kind: 'blocked-by', blocker }
}

function act_of(note: string): ParentAct | undefined {
	if (note.includes(FORMS.latest.command)) return { kind: 'latest' }
	if (note.includes(FORMS.neutral.command)) return neutral_of(note)
	if (REVIEW_ROUND.test(note)) return { kind: REVIEW_KIND }

	return blocked_of(note)
}

// The outcome's next action names no review round: a plain `run:park <N> --clear` there is the ordinary
// resume, so the round is read from the permission line alone.
function outcome_act_of(park: string): ParentAct | undefined {
	const act = act_of(issue_outcome.next_of(park) ?? '')

	return act?.kind === REVIEW_KIND ? undefined : act
}

// The act read from the parent's permission line, else — that line naming none, or the pick needing no
// permission — from the outcome's next action. A person's pick has none.
function act_of_pick(park: string): ParentAct | undefined {
	const permission = run_park_body.parent_pick_permission(park)

	if (permission !== undefined) return act_of(permission) ?? outcome_act_of(park)

	return run_park_body.auto_pick(park) === undefined ? undefined : outcome_act_of(park)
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

	return act_of_pick(park)
}

const backlog_drive_parent_act = { pick }

export type { ParentAct }
export { backlog_drive_parent_act }
