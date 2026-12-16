import { git_ancestor } from '#scripts/git/git-ancestor'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { measure_declaration, type MeasureDeclaration } from '#scripts/issue/measure-declaration'
import { premise_judge, type PremiseRun } from '#scripts/issue/premise-judge'
import { session_cite } from '#scripts/issue/session-cite'
import { trusted_measure, type TrustedBody } from '#scripts/issue/trusted-measure'
import { lane_registry } from './lane-registry'

// joshuafolkken/kit#7022: an issue filed on a premise that no longer held (joshuafolkken/kit#6982) reached
// a lane, which noticed only by chance before implementing. A first `lane:plan` re-runs every premise
// line (`measure-declaration.ts` → `premise_prefix`) through the trusted-measure boundary `backlog:drive` uses, prints each
// value, and stops the lane before the first edit when one does not hold. An issue with no premise line
// runs nothing, so its answer is unchanged.

// The main worktree's HEAD, resolved from any linked worktree (git's `main-worktree/` ref prefix).
const MAIN_WORKTREE_HEAD = 'main-worktree/HEAD'

interface Measured {
	unmet: boolean
	value: string
}

// How many premise lines the listing shows for `issue`, or `undefined` when it does not carry the issue
// (not opted in, past the cutoff, or an unread listing), so only the full read can tell.
function listed_premises(
	issue: number,
	issues: ReadonlyArray<OpenIssueData> | undefined,
): number | undefined {
	const listed = issues?.find((candidate) => candidate.number === issue)

	return listed === undefined ? undefined : measure_declaration.premises(listed.body ?? '').length
}

// joshuafolkken/kit#9125: a measurement that timed out under load says nothing about the premise, so it
// is reported as an error and never counted as unmet. A command that ran and failed still stops the lane.
function measured(premise: PremiseRun): Measured {
	if (premise.kind === 'failed' && premise.timed_out) {
		return { unmet: false, value: `not measured, error (${premise.message}); re-run to check it` }
	}

	if (premise.kind === 'failed') return { unmet: true, value: `failed (${premise.message})` }

	const { verdict } = premise
	const value = 'value' in verdict ? String(verdict.value) : verdict.kind

	return { unmet: verdict.kind !== 'pass', value }
}

// joshuafolkken/kit#9846: filing measures in the main checkout, so a premise reading a file only it has
// (an untracked record) fails in the lane worktree. The lane, cut from `origin/main`, measures first, and
// only a command that failed there is re-run in the main checkout, and only when that checkout's HEAD
// contains the lane's: a lagging one could pass a premise that no longer holds (#7022), so a value out of
// the bound is kept as well. A timeout is not re-run.
function measured_in(
	declaration: MeasureDeclaration,
	source: TrustedBody,
	root: string | undefined,
): Measured {
	const lane = premise_judge.run_of(declaration, source)

	if (root === undefined || lane.kind !== 'failed' || lane.timed_out) return measured(lane)

	return measured(premise_judge.run_of(declaration, source, root))
}

// The main checkout a failed premise is re-run in, or `undefined` when its HEAD lacks the lane's.
async function fallback_root(): Promise<string | undefined> {
	const is_current = await git_ancestor.is_ancestor('HEAD', MAIN_WORKTREE_HEAD)

	return is_current ? await lane_registry.main_repository_root() : undefined
}

// The premise's value goes on stderr; one that does not hold is returned for the stop.
function checked(
	declaration: MeasureDeclaration,
	source: TrustedBody,
	root: string | undefined,
): string | undefined {
	const result = measured_in(declaration, source, root)
	const line = `${measure_declaration.format(declaration)} measured ${result.value}`

	console.error(`premise: ${line}`)

	return result.unmet ? line : undefined
}

// The premises are read from the trusted body. A body that cannot be trusted runs nothing: it stops
// the lane when the listing shows premises, and leaves an issue whose premises are unknown as before.
async function failed_premises(
	issue: number,
	issues: ReadonlyArray<OpenIssueData> | undefined,
): Promise<ReadonlyArray<string>> {
	const listed = listed_premises(issue, issues)

	if (listed === 0) return []
	const read = await trusted_measure.read_trusted_body(String(issue))

	if (read.kind === 'refused') return listed === undefined ? [] : [`not re-run: ${read.reason}`]
	const root = await fallback_root()

	return measure_declaration
		.premises(read.body)
		.flatMap((declaration) => checked(declaration, read, root) ?? [])
}

// The stop's reason when a premise of `issue` does not hold, else `undefined`.
async function stop_text(
	issue: number,
	issues: ReadonlyArray<OpenIssueData> | undefined,
): Promise<string | undefined> {
	const failed = await failed_premises(issue, issues)

	if (failed.length === 0) return undefined

	return `premise: ${session_cite.issue(issue)}'s premises do not hold (${failed.join('; ')}), so the lane stops before implementing: park it with these values (backlogrun-park.md → "park and continue").`
}

const lane_plan_premise = { stop_text }

export { lane_plan_premise }
