import { issue_outcome } from '#scripts/issue/issue-outcome'
import { run_park_body } from './run-park-body'

// **A park handing the parent a relaunch names the command the parent types** (joshuafolkken/kit#9361):
// a recommended parent relaunch (`lane:launch 9330` in its permission's parentheses) carries
// `pnpm josh lane:launch …` as its `josh:outcome`, so the board's decision row is the line to run, not a
// paraphrase. Filing, closing and folding go through `backlog:triage --adopt`, so their outcome is free.

const JOSH_PREFIX = 'pnpm josh '

// The refusal for a relaunch park whose outcome is not that command; `undefined` for none.
function problem_of(body: string): string | undefined {
	if (!run_park_body.relaunch_pick(body)) return undefined
	const command = run_park_body.RELAUNCH_COMMAND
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
