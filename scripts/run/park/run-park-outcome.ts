import { issue_outcome } from '#scripts/issue/issue-outcome'
import { run_park_body } from './run-park-body'

// **A park handing the parent an action names the command the parent types** (joshuafolkken/kit#9361):
// a recommended parent action whose permission names a josh command (`lane:launch 9330` in its
// parentheses) carries that command as its `josh:outcome`, so the board's decision row is the line to
// run, not a paraphrase.

const WORD_BREAK = /[\s()（）]/u
const COMMAND_MARK = ':'
const JOSH_PREFIX = 'pnpm josh '

function command_of(body: string): string | undefined {
	const permission = run_park_body.parent_pick_permission(body) ?? ''

	return permission.split(WORD_BREAK).find((word) => word.includes(COMMAND_MARK))
}

// The refusal for a parent-action park whose outcome is not that command; `undefined` for none.
function problem_of(body: string): string | undefined {
	const command = command_of(body)

	if (command === undefined) return undefined
	const expected = `${JOSH_PREFIX}${command}`

	if (issue_outcome.next_of(body)?.startsWith(expected) === true) return undefined

	return `Park refused: the pick is the parent's ${command}, so --outcome is the command the parent runs: "${expected} …"`
}

function is_refused(body: string): boolean {
	const problem = problem_of(body)

	if (problem !== undefined) console.error(problem)

	return problem !== undefined
}

const run_park_outcome = { is_refused, problem_of }

export { run_park_outcome }
