// The issue-number citation ceiling of every agent-read document — an exact ratchet.
//
// Issue-number citations and the "why / measured / rejected" prose around them are what swell the
// documents an agent reads at run time; a reduction epic cuts them only for the next PRs to add them
// back, because nothing held the reduced count. This list is that hold:
// `issue-citation-budget.test.ts` fails `pnpm josh gate` when an agent-read document cites more issue
// numbers than its entry records, and when it cites fewer — a reduction must lower its entry in the
// same PR, so the ceiling follows the count down and never sits loose above it. A document absent from
// the list has a ceiling of zero. History belongs in the procedure's section of a rationale page —
// `docs/maintainers/overview-rationale.md`, `workflow-commands-rationale.md`, or for any other
// procedure its own `<topic>-rationale.md` — which this budget does not hold (`docs/maintainers/residency-rationale.md` → "The issue-citation ratchet").
//
// The ratchet is exact rather than block-quantized like `document-byte-budget.ts`: a single added
// citation is the growth this exists to refuse, so there is no headroom to quantize.

interface CitationBudget {
	path: string
	citations: number
}

// An issue number as a document cites it — `#1234` or `joshuafolkken/kit#1234`. Three digits or more,
// so a placeholder (`#N`, `#<N>`) and a list ordinal are not counted.
const CITATION_PATTERN = /#\d{3,}\b/gu

const ISSUE_CITATION_BUDGET: ReadonlyArray<CitationBudget> = [
	// The kit-only board-theme skill links its worked examples.
	{ path: '.claude/skills/board-theme/SKILL.md', citations: 15 },
	// The render-cost steps point at the budget test's Issue and the Issue holding the --timing baseline.
	{ path: '.claude/skills/board-theme/render-cost.md', citations: 3 },
	// The theme export steps name the epic whose themes they move out.
	{ path: '.claude/skills/board-theme/theme-export.md', citations: 1 },
	// The add-on upkeep page's commit-msg example names a placeholder Issue `#123`.
	{ path: '.claude/skills/board-theme/theme-export-addon-pitfalls-upkeep.md', citations: 1 },
	// The design-consultant brief rule points at the Issue holding the cost measurement to repeat.
	{ path: '.claude/skills/workflow-commands/delegation.md', citations: 1 },
	{ path: 'docs/josh-commands-backlog.md', citations: 13 },
	{ path: 'docs/josh-commands-lane.md', citations: 1 },
	{ path: 'docs/josh-commands-run.md', citations: 4 },
	{ path: 'docs/josh-commands.md', citations: 2 },
	{ path: 'prompts/collaboration-workflow/file-edits.md', citations: 1 },
	{ path: 'prompts/collaboration-workflow/glossary.md', citations: 1 },
	{ path: 'prompts/collaboration-workflow/issue-citation.md', citations: 1 },
	{ path: 'prompts/collaboration-workflow/issue-template.md', citations: 1 },
	{ path: 'prompts/collaboration-workflow/operating-rules.md', citations: 3 },
	{ path: 'prompts/collaboration-workflow/output-bounds.md', citations: 3 },
	{ path: 'prompts/collaboration-workflow/overview.md', citations: 1 },
	{ path: 'prompts/collaboration-workflow/plan-comment.md', citations: 1 },
	{ path: 'prompts/collaboration-workflow/principles.md', citations: 1 },
	{ path: 'prompts/collaboration-workflow/report-format.md', citations: 7 },
	{ path: 'prompts/collaboration-workflow/residency.md', citations: 3 },
	{ path: 'prompts/collaboration-workflow/rule-delivery.md', citations: 4 },
	{ path: 'prompts/collaboration-workflow/shell-body.md', citations: 2 },
	{ path: 'prompts/collaboration-workflow/turn-batching.md', citations: 2 },
	{ path: 'prompts/collaboration-workflow/wip-cap.md', citations: 2 },
	{ path: 'prompts/refactoring.md', citations: 1 },
	{ path: 'prompts/review-rubric.md', citations: 1 },
	{ path: 'prompts/sonar-hotspot-handling.md', citations: 2 },
	{ path: 'prompts/testing-guide.md', citations: 2 },
]

const BUDGET_FILE = 'scripts/document/issue-citation-budget.ts'

function count_citations(text: string): number {
	return text.match(CITATION_PATTERN)?.length ?? 0
}

// The recorded ceiling for one path — zero when the list carries no entry for it.
function recorded_citations_for(relative_path: string): number {
	return ISSUE_CITATION_BUDGET.find((entry) => entry.path === relative_path)?.citations ?? 0
}

function over_budget_message(relative_path: string, current: number, recorded: number): string {
	const hint = `move the history to the procedure's section in docs/maintainers/overview-rationale.md or workflow-commands-rationale.md (another procedure: its <topic>-rationale.md), or record ${current.toString()} in ${BUDGET_FILE} so the reason shows in the PR diff`

	return `${relative_path} cites ${current.toString()} issue numbers, over its ceiling of ${recorded.toString()}. Cut the citations — ${hint}.`
}

function stale_budget_message(relative_path: string, current: number, recorded: number): string {
	const hint = `lower its entry to ${current.toString()} in ${BUDGET_FILE} (remove the entry at 0) so the ratchet holds the reduction`

	return `${relative_path} cites ${current.toString()} issue numbers but records ${recorded.toString()}. ${hint}.`
}

// The failure for one document, or undefined when its count equals its record. Growth and a
// reduction left unrecorded both fail, which is what makes the ceiling a ratchet rather than a cap.
function citation_violation(
	relative_path: string,
	current: number,
	recorded: number,
): string | undefined {
	if (current > recorded) return over_budget_message(relative_path, current, recorded)
	if (current < recorded) return stale_budget_message(relative_path, current, recorded)

	return undefined
}

const issue_citation_budget = {
	ISSUE_CITATION_BUDGET,
	citation_violation,
	count_citations,
	recorded_citations_for,
}

export type { CitationBudget }
export { issue_citation_budget }
