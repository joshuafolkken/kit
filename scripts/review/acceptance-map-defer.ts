import { issue_cite } from '#scripts/issue/issue-cite'
import { acceptance_defer_mark } from './acceptance-defer-mark'
import { acceptance_map, type Criterion, type MapRows } from './acceptance-map'

// **A criterion is settled on the Issue, not only in the pull request body** (joshuafolkken/kit#9146):
// ticked, marked `→ #M` by `josh issue:defer`, or left to the merge (`POST_MERGE_PREFIX`). A deferral row
// alone left the Issue reading as unmet, and the issue it named was never asked whether it took the
// criterion over — so the merge also refuses a mark whose issue carries no reference to the criterion's
// identifier. Whether a tick is true is not checked here.

const { REFERENCE_LABEL } = acceptance_defer_mark

interface Resolution {
	open: ReadonlyArray<Criterion>
	dropped: ReadonlyArray<Criterion>
}

// Before the gate only a pending row leaves its criterion open: a row already settled (met or deferred)
// asks for the Issue's tick or mark there, since the ship's preflight refused it at the largest context
// (joshuafolkken/kit#9486) — `acceptance:check` ticks a met one first (`met_open`); at the merge every
// open criterion is refused.
function open_criteria(
	criteria: ReadonlyArray<Criterion>,
	rows: MapRows,
	is_draft: boolean,
): ReadonlyArray<Criterion> {
	const settled = new Set([...rows.met, ...rows.deferrals.map((deferral) => deferral.id)])

	return criteria.filter(
		(criterion) => criterion.is_open === true && (!is_draft || settled.has(criterion.id)),
	)
}

// The open criteria a met row claims: the row is the claim `josh issue:tick` would record, so the Issue
// takes the tick from it. A deferral row is left to `josh issue:defer`'s mark.
function met_open(criteria: ReadonlyArray<Criterion>, rows: MapRows): ReadonlyArray<string> {
	return criteria
		.filter((criterion) => criterion.is_open === true && rows.met.has(criterion.id))
		.map((criterion) => criterion.id)
}

function marked(criteria: ReadonlyArray<Criterion>): ReadonlyArray<Criterion> {
	return criteria.filter((criterion) => criterion.deferred_to !== undefined)
}

// The issue a criterion moved to takes it over by carrying its identifier — in the reference line
// `josh issue:defer` writes, or anywhere the rewritten criterion quotes it.
function carries(target_body: string | undefined, id: string): boolean {
	return target_body?.includes(id) === true
}

// `repo` qualifies the source issue when the line lands in another repository.
function reference_line(issue: string, id: string, reason: string, repo = ''): string {
	return `${REFERENCE_LABEL} ${issue_cite.plain_for('github', issue, repo)} \`${id}\` ${reason}`
}

function is_clear(resolution: Resolution): boolean {
	return resolution.open.length === 0 && resolution.dropped.length === 0
}

function resolution_lines(issue: string, resolution: Resolution): ReadonlyArray<string> {
	const tick = `pnpm josh issue:tick ${issue} <ac-id>`
	const defer = `pnpm josh issue:defer ${issue} <ac-id> <M> <reason>`

	return [
		...acceptance_map.listed(
			`Criteria neither ticked nor marked deferred on the Issue — a met one: \`${tick}\`; a moved one: \`${defer}\`:`,
			resolution.open.map((criterion) => `- \`${criterion.id}\` ${criterion.text}`),
		),
		...acceptance_map.listed(
			`Deferrals whose issue carries no reference to the criterion — re-run \`${defer}\`, which adds its \`${REFERENCE_LABEL}\` line:`,
			resolution.dropped.map(
				(criterion) => `- \`${criterion.id}\` → ${criterion.deferred_to ?? ''}`,
			),
		),
	]
}

const acceptance_map_defer = {
	carries,
	is_clear,
	marked,
	met_open,
	open_criteria,
	reference_line,
	resolution_lines,
}

export type { Resolution }
export { acceptance_map_defer }
