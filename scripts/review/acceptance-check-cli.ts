#!/usr/bin/env tsx
import { git_branch } from '#scripts/git/git-branch'
import { git_issue } from '#scripts/git/git-issue'
import { cli_entry } from '#scripts/lib/cli-entry'
import { acceptance_map_check } from './acceptance-map-check'
import { acceptance_settle } from './acceptance-settle'

// `josh acceptance:check` — `josh ship`'s acceptance-map refusal asked before the review, of the body the
// next ship delivers (the ship body draft, else the open PR's), with a row still pending counted as a
// row: a criterion with no row stops it (joshuafolkken/kit#7727), as does a met or deferral row whose
// criterion the Issue has not ticked or marked (joshuafolkken/kit#9486). `run:chain` runs it first,
// before the self-check, `check:related` and `run:review` (joshuafolkken/kit#9977). No body yet passes — ship writes every row into its draft. What the draft and its met
// rows already answer is settled first (`acceptance-settle.ts`), so only what needs the run is refused.
// Exit 0, 1 on a refusal, 2 on a usage error.

const USAGE = 'Usage: josh acceptance:check'
const PASS = 'acceptance:check: pass'
const REFUSED_EXIT = 1
const USAGE_EXIT = 2
const FIRST_ARGUMENT = 2

async function refusal(issue: string): Promise<string | undefined> {
	const { body, lines } = await acceptance_settle.settle(issue)

	for (const line of lines) console.info(line)
	if (body === undefined) return undefined

	return await acceptance_map_check.body_refusal(issue, body, { pending_present: true })
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	if (argv.length > 0) {
		console.error(USAGE)

		return USAGE_EXIT
	}

	const issue = git_issue.branch_number(await git_branch.current())
	const problem = issue === undefined ? undefined : await refusal(issue)

	if (problem === undefined) {
		console.info(PASS)

		return 0
	}

	console.error(problem)

	return REFUSED_EXIT
}

if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await run(process.argv.slice(FIRST_ARGUMENT))
}

const acceptance_check_cli = { PASS, USAGE, run }

export { acceptance_check_cli }
