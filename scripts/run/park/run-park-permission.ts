// The permission-line vocabulary of a park option (joshuafolkken/kit#7818): the one place both the
// schema `run:park` prints and the check refusing a value off it are built from. A parent action written
// in free text (an Issue close in prose) is neither a close nor a filing to `backlog:triage --adopt`, so it
// would requeue the lane into the same dead end; the value before any parenthesized note must be one
// of these words.

// The permission a parent adopts with no person and no action of its own.
const AUTO_PERMISSION = 'なし'
// An option needing the parent's own action (filing, closing, editing an Issue): adopting it is not
// taking it, so the lane must not resume before the parent has (joshuafolkken/kit#7001).
const PARENT_PERMISSION = '親'
// An option naming `issue:file` under the parent permission is the parent's filing
// (joshuafolkken/kit#7771), adopted only once the Issue it files exists. A lane child files its own tier A,
// interrupt and deferral Issues (`observation-filing.md` → "Who files from a lane"), so the same command
// under any other permission is the child's own and is not refused (joshuafolkken/kit#9737).
const FILING_COMMAND = 'issue:file'
// An option closing the Issue without implementing names `issue:close` (joshuafolkken/kit#7805): the
// parent's `backlog:triage --adopt` closes it as not planned and returns the lane instead of a requeue.
const CLOSE_COMMAND = 'issue:close'
// An option shipping this Issue in another Issue's pull request names `lane:fold` (joshuafolkken/kit#7985):
// a child cannot fold its own lane, so the parent's adopt runs the fold instead of a requeue.
const FOLD_COMMAND = 'lane:fold'
// An option updating the dependencies names `josh latest` (joshuafolkken/kit#9441): a lane may not run it
// (`latest-lane-guard.ts`), so `backlog:drive` runs it in the primary checkout and relaunches the lane.
const LATEST_COMMAND = 'josh latest'
// An option changing only tests, type declarations or documents names `behavior-neutral` and the paths it
// changes (joshuafolkken/kit#9485): `backlog:drive` checks every path and decides it, a path it cannot
// check leaves it to a person.
const NEUTRAL_COMMAND = 'behavior-neutral'
// An option granting one more final review round after a spent one names `run:park <N> --clear`
// (joshuafolkken/kit#9587): `backlog:drive` grants it once per Issue.
const REVIEW_COMMAND = 'run:park'
// An option waiting on another Issue's merge names `backlog:triage --apply <N> --blocked-by <M>`
// (joshuafolkken/kit#9587): `backlog:drive` records the wait.
const BLOCKED_COMMAND = 'backlog:triage --apply'
// The tier no parent takes, even on a person's behalf: trust settings, third parties, destructive acts.
const PERSON_TIER = 'C'
const PERSON_PERMISSION = '人'
const PERMISSION_VALUES: ReadonlyArray<string> = [
	AUTO_PERMISSION,
	PARENT_PERMISSION,
	'owner コメント',
	'epic 編集',
	'信頼設定',
	PERSON_PERMISSION,
]
const NOTE_START = /[（(]/u

// A parent's act a permission note names: `<N>` is the parked Issue, `<M>` another; `driven` marks an
// act `backlog:drive` takes itself (`backlog-drive-parent-act.ts`), the rest wait for the parent's adopt.
interface ParentForm {
	readonly use: string
	readonly command: string
	readonly args: string
	readonly driven: boolean
}

// The one list the schema's parent forms, the forms the refusal shows and the driver's reading are built
// from (joshuafolkken/kit#9587).
const PARENT_FORMS = {
	close: { use: 'closing without implementing', command: CLOSE_COMMAND, args: '', driven: false },
	filing: { use: 'filing an Issue', command: FILING_COMMAND, args: ' …', driven: false },
	fold: {
		use: "shipping in another Issue's pull request",
		command: FOLD_COMMAND,
		args: ' <N> --into #<M>',
		driven: false,
	},
	latest: {
		use: 'a dependency update the lane cannot run',
		command: LATEST_COMMAND,
		args: '',
		driven: true,
	},
	neutral: {
		use: 'a change to tests, .d.ts or documents only',
		command: NEUTRAL_COMMAND,
		args: ' <path> …',
		driven: true,
	},
	review: {
		use: 'one more final review round after a spent one',
		command: REVIEW_COMMAND,
		args: ' <N> --clear',
		driven: true,
	},
	blocked: {
		use: "waiting on another Issue's merge",
		command: BLOCKED_COMMAND,
		args: ' <N> --blocked-by <M>',
		driven: true,
	},
} satisfies Readonly<Record<string, ParentForm>>

function form_of(form: ParentForm): string {
	return `${PARENT_PERMISSION}（${form.command}${form.args}）`
}

const PARENT_CLOSE = form_of(PARENT_FORMS.close)
const PARENT_FILING = form_of(PARENT_FORMS.filing)
const PARENT_FOLD = form_of(PARENT_FORMS.fold)

function value_of(permission: string): string {
	return permission.split(NOTE_START, 1)[0]?.trim() ?? ''
}

// Why `permission` is off the vocabulary, naming the parent's close and filing forms; `undefined` on it.
function problem_of(name: string, permission: string): string | undefined {
	const value = value_of(permission)

	if (PERMISSION_VALUES.includes(value)) return undefined
	const words = PERMISSION_VALUES.join(' | ')

	return `${name} names "${value}" as its permission; write one of: ${words} — a parent close is "${PARENT_CLOSE}", a parent filing "${PARENT_FILING}", a parent fold "${PARENT_FOLD}"`
}

interface TieredPermission {
	tier?: string | undefined
	permission?: string | undefined
}

// A tier C option naming the parent's permission (joshuafolkken/kit#9172): `backlog:triage --adopt`
// refuses every tier C option as a person's, so no parent ever takes it. `undefined` for a consistent pair.
function tier_problem(name: string, option: TieredPermission): string | undefined {
	const permission = option.permission ?? ''

	if (option.tier !== PERSON_TIER || !permission.startsWith(PARENT_PERMISSION)) return undefined

	return `${name} is tier ${PERSON_TIER}, a person's to take, but names "${permission}" as its permission; write "- 必要な権限: ${PERSON_PERMISSION}" with a "person:" outcome, or tier A|B for the parent's action (a parent close is "${PARENT_CLOSE}")`
}

// The vocabulary problem of an option's permission, then its pairing with the tier.
function option_problem(name: string, option: TieredPermission): string | undefined {
	return problem_of(name, option.permission ?? '') ?? tier_problem(name, option)
}

function schema_lines(): ReadonlyArray<string> {
	return [
		`   - 必要な権限: ${PERMISSION_VALUES.join(' | ')}`,
		`   (tier ${PERSON_TIER}: - 必要な権限: ${PERSON_PERMISSION}; a ${PARENT_PERMISSION}（…） action is tier A|B)`,
		...Object.values(PARENT_FORMS).map(
			(form: ParentForm) => `   (${form.use}: - 必要な権限: ${form_of(form)})`,
		),
	]
}

const run_park_permission = {
	AUTO_PERMISSION,
	CLOSE_COMMAND,
	FILING_COMMAND,
	FOLD_COMMAND,
	LATEST_COMMAND,
	NEUTRAL_COMMAND,
	PARENT_FORMS,
	PARENT_PERMISSION,
	PERSON_TIER,
	form_of,
	option_problem,
	problem_of,
	schema_lines,
	tier_problem,
}

export { run_park_permission }
