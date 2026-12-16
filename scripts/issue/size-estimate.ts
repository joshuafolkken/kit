import { lane_implement_rate, type ImplementRate } from '#scripts/lane/lane-implement-rate'
import type { SizeRatios } from '#scripts/lane/lane-size-stats'
import { lane_stage_budget } from '#scripts/lane/lane-stage-budget'
import { declared_growth } from '#scripts/split/declared-growth'
import { split_assess, type SizeMeasurement } from '#scripts/split/split-assess'
import { z } from 'zod'
import { issue_body_keys } from './issue-body-keys'
import { SPLIT_ROUTE_LABEL } from './issue-labels'
import { markdown_section } from './markdown-section'
import { size_estimate_target } from './size-estimate-target'

// joshuafolkken/kit#4675: a request clearly over the split guide reached a lane as one Issue because
// nothing asked for its size when it was filed, and a split is cheapest at filing time. Every filing
// declares its estimate under the background heading, so it stays on the Issue; one over the guide is
// refused unless it is filed as a split or says why it stays one Issue.
//
// **The guide is `split_assess`'s, never a copy** — the measured diff and the declared estimate are
// judged by one `verdict_for`. An epic (a body carrying `## Split rationale`) declares no estimate:
// its children do.
//
// Each axis grows by the recent merged lanes' 75th percentile, independently of the implement rate.
// `parse` keeps the declared counts: `lane:plan` reads them as declared.

const EPIC_HEADING = '## Split rationale'
const HEADING_PREFIX = '## '
const estimate_schema = z.object({ files: z.coerce.number(), lines: z.coerce.number() })
const IMPLEMENT_BUDGET = lane_stage_budget.BUDGET_MINUTES.implement
// joshuafolkken/kit#7074: the size bar is twice the implement budget — below it, a split adds a lane's
// fixed stages, which cost more than the implement minutes it saves.
const BAR_BUDGETS = 2
const BAR_MINUTES = BAR_BUDGETS * IMPLEMENT_BUDGET

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function background_heading(): string {
	return issue_body_keys.heading('background')
}

function size_prefix(): string {
	return issue_body_keys.prefix('size')
}

function declaration_line(): string {
	return `${size_prefix()} ${issue_body_keys.size_value('<N>', '<M>')}`
}

function missing(): string {
	return `missing size estimate: declare \`${declaration_line()}\` under ${background_heading()}`
}

// The refusal ends in a line ready to paste (joshuafolkken/kit#5225).
function malformed(): string {
	const lead = size_prefix()
	const example = `${lead} ${issue_body_keys.size_value('3', '60')}`

	return `\`${lead}\` must be written ${declaration_line()}\n${example}`
}

function declared(body: string, prefix: string): string | undefined {
	const background = markdown_section.section_lines(body, background_heading()).join('\n')
	const line = markdown_section
		.unfenced_lines(background)
		.map((text) => text.trim())
		.find((text) => text.startsWith(prefix))

	return line?.slice(prefix.length).trim()
}

// The declared size value, or '' when the body declares none.
function declared_size(body: string): string {
	return declared(body, size_prefix()) ?? ''
}

function is_estimate_line(text: string, lead: string): boolean {
	const trimmed = text.trim()

	return (
		trimmed.startsWith(lead) &&
		issue_body_keys.size_counts(trimmed.slice(lead.length).trim()) !== undefined
	)
}

// joshuafolkken/kit#5758: a decision that widens an Issue's scope states the new estimate in its
// record; this is that line, trimmed, or `undefined` when the record states none that parses.
function stated_line(record: string): string | undefined {
	const lead = size_prefix()

	return markdown_section
		.unfenced_lines(record)
		.find((text) => is_estimate_line(text, lead))
		?.trim()
}

// The index of the estimate line `parse` reads — the first under the background heading, before the
// next heading — or -1.
function declared_index(visible: ReadonlyArray<string>): number {
	const heading = background_heading()
	const start = visible.findIndex((text) => text.trim() === heading) + 1
	if (start === 0) return -1
	const section = visible.slice(start)
	const end = section.findIndex((text) => text.trimStart().startsWith(HEADING_PREFIX))
	const bounded = end === -1 ? section : section.slice(0, end)
	const lead = size_prefix()
	const at = bounded.findIndex((text) => text.trimStart().startsWith(lead))

	return at === -1 ? -1 : start + at
}

// `body` with its declared estimate line replaced by `line`, keeping the line's indentation; unchanged
// when it declares none.
function restated(body: string, line: string): string {
	const lines = [...markdown_section.lines_of(body)]
	const at = declared_index(markdown_section.unfenced_lines(body))
	const current = lines[at]
	if (current === undefined) return body
	lines[at] = `${current.slice(0, current.length - current.trimStart().length)}${line}`

	return lines.join('\n')
}

function is_epic(body: string): boolean {
	return markdown_section.has_line(body, EPIC_HEADING)
}

// A declared count as the guide and the cap judge it.
function grown(count: number, axis: 'files' | 'lines', growth?: SizeRatios): number {
	return count * declared_growth.factor(growth, axis)
}

function guide_for(rate?: ImplementRate): ReturnType<typeof split_assess.guide_for> {
	return split_assess.guide_for(IMPLEMENT_BUDGET, rate)
}

// The measured implement rate and per-axis growth a judgment reads; each falls back when missing.
interface SizeRates {
	rate?: ImplementRate | undefined
	growth?: SizeRatios | undefined
}

// The declared estimate, its verdict judged on the grown counts, or `undefined` when there is none or
// it does not parse.
function parse(body: string, { rate, growth }: SizeRates = {}): SizeMeasurement | undefined {
	const read = estimate_schema.safeParse(issue_body_keys.size_counts(declared_size(body)))

	if (!read.success) return undefined
	const { files, lines } = read.data

	return {
		files,
		lines,
		verdict: split_assess.verdict_for(
			grown(files, 'files', growth),
			grown(lines, 'lines', growth),
			guide_for(rate),
		),
	}
}

// The declared counts, the factor and the grown counts, as every refusal prints them.
function growth_text(growth?: SizeRatios): string {
	return growth?.files === undefined && growth?.lines === undefined
		? `× ${String(declared_growth.factor(growth, 'files'))}`
		: `(${declared_growth.text(growth)})`
}

function projected(estimate: SizeMeasurement, growth?: SizeRatios): string {
	const declared_counts = `${String(estimate.files)} file(s) / ${String(estimate.lines)} line(s)`
	const grown_counts = `${String(grown(estimate.files, 'files', growth))} file(s) / ${String(grown(estimate.lines, 'lines', growth))} line(s)`

	return `size estimate ${declared_counts} ${growth_text(growth)} = ${grown_counts}`
}

// The shape check `issue:lint` makes: the declaration is there and parses. The guide needs the route,
// which only `issue:file` knows, so it is `guide_problem`'s.
function problems(body: string): ReadonlyArray<string> {
	if (is_epic(body)) return []
	if (declared(body, size_prefix()) === undefined) return [missing()]

	return parse(body) === undefined ? [malformed()] : []
}

// Whether the body declares why it stays one Issue — the only excuse from the size bar
// (joshuafolkken/kit#7005). A template's placeholder left in is no reason (joshuafolkken/kit#9264).
function is_reasoned(body: string): boolean {
	const reason = declared(body, split_assess.reason_prefix()) ?? ''

	return reason !== '' && !size_estimate_target.is_unfilled(reason)
}

// A split filing, or one that declares why it stays one Issue, passes over the guide.
function is_excused(body: string, route: string | undefined): boolean {
	return route === SPLIT_ROUTE_LABEL || is_reasoned(body)
}

// The counts and any guide overrun, shared by filing refusals and `backlog:next`'s offer note.
function exceeded(estimate: SizeMeasurement, { rate, growth }: SizeRates = {}): string {
	if (estimate.verdict === split_assess.SINGLE_VERDICT) return projected(estimate, growth)
	const guide = guide_for(rate)

	return `${projected(estimate, growth)} exceeds the guide (more than ${String(guide.files)} files or ${String(guide.lines)} lines)`
}

function refusal(estimate: SizeMeasurement, rates: SizeRates = {}): string {
	return `${exceeded(estimate, rates)} — file it split (\`--route split\`) or declare ${size_estimate_target.reason_hint()}; split-assessment.md → "${split_assess.QUESTION_SECTION}"`
}

// The declared estimate when it is over the guide, whatever excuses it; `undefined` under it or with
// no parsable estimate.
function guide_exceeded(body: string, rates: SizeRates = {}): SizeMeasurement | undefined {
	const estimate = parse(body, rates)

	return estimate?.verdict === split_assess.SPLIT_VERDICT ? estimate : undefined
}

// The declared estimate when it is over the guide and not excused; `undefined` under it, on a split
// filing, with the reason declared, or with no parsable estimate. `issue:file` and `backlog:next` both
// judge through it (joshuafolkken/kit#5384).
function over_guide(
	body: string,
	route: string | undefined,
	rates: SizeRates = {},
): SizeMeasurement | undefined {
	return is_excused(body, route) ? undefined : guide_exceeded(body, rates)
}

// joshuafolkken/kit#5935: a split filing passes the guide at filing, yet a lane still lands past its
// doubled declaration, so `backlog:next` warns on the declared estimate of a split child over the
// guide; `undefined` under it, on any other route, or with no parsable estimate.
function split_over_guide(
	body: string,
	route: string | undefined,
	rates: SizeRates = {},
): SizeMeasurement | undefined {
	return route === SPLIT_ROUTE_LABEL ? guide_exceeded(body, rates) : undefined
}

// The declared estimate when it is over the cap (joshuafolkken/kit#5502); a split filing, or a declared
// reason it stays one deliverable — the pre-start split decision — excuses it, as numbers alone never
// force a split (joshuafolkken/kit#6602). `issue:file` and `backlog:next` both judge through it.
function over_cap(
	body: string,
	route: string | undefined,
	rates: SizeRates = {},
): SizeMeasurement | undefined {
	const estimate = parse(body, rates)
	const { rate, growth } = rates

	if (estimate === undefined || is_excused(body, route)) return undefined

	return split_assess.is_over_cap(
		grown(estimate.files, 'files', growth),
		grown(estimate.lines, 'lines', growth),
		guide_for(rate),
	)
		? estimate
		: undefined
}

// The filing route a row's labels carry — the split route, or none.
function route_of(labels: ReadonlyArray<string>): string | undefined {
	return labels.includes(SPLIT_ROUTE_LABEL) ? SPLIT_ROUTE_LABEL : undefined
}

// The counts against the cap, shared by the filing refusal and `backlog:next`'s size note.
function capped(estimate: SizeMeasurement, { rate, growth }: SizeRates = {}): string {
	const { cap } = guide_for(rate)

	return `${projected(estimate, growth)} exceeds the cap (more than ${String(cap.files)} files or ${String(cap.lines)} lines) with no \`${split_assess.reason_prefix()}\``
}

function cap_refusal(estimate: SizeMeasurement, rates: SizeRates = {}): string {
	return `${capped(estimate, rates)} — with separately-mergeable parts, file an ordered epic of \`--route split\` children (the mechanical changes first, the child that switches the setting on last); one deliverable, declare ${size_estimate_target.reason_hint()}; split-assessment.md → "${split_assess.QUESTION_SECTION}"`
}

// The implement minutes the grown declared lines take at the measured rate; only the lines are read,
// so the ledger's recorded `declared` size projects as the body's does (joshuafolkken/kit#7785).
function projected_minutes(
	estimate: Pick<SizeMeasurement, 'lines'>,
	rate: ImplementRate,
	growth?: SizeRatios,
): number {
	return lane_implement_rate.minutes_for(grown(estimate.lines, 'lines', growth), rate)
}

// The most declared lines whose grown count projects within the size bar at `rate` — the one number
// the filing refusal, `lane:plan`'s lines axis and `backlog:next`'s note judge by
// (joshuafolkken/kit#7074); `undefined` with no usable rate.
function declared_lines_bar({ rate, growth }: SizeRates = {}): number | undefined {
	const lines = lane_implement_rate.lines_for(BAR_MINUTES, rate)

	return lines === undefined
		? undefined
		: Math.floor(lines / declared_growth.factor(growth, 'lines'))
}

// The declared estimate of a body with no declared reason it stays one deliverable.
function unreasoned(body: string, rates: SizeRates = {}): SizeMeasurement | undefined {
	return is_reasoned(body) ? undefined : parse(body, rates)
}

interface BarOverrun {
	estimate: SizeMeasurement
	rate: ImplementRate
	bar: number
}

// An estimate declaring more lines than the size bar allows (joshuafolkken/kit#6025); `undefined` for
// one declaring why it stays one deliverable (joshuafolkken/kit#6602), with no measured rate, or within
// the bar. A split filing is judged too — its exemption is the guide's alone (joshuafolkken/kit#7005).
function bar_overrun(
	body: string,
	rate: ImplementRate | undefined,
	growth?: SizeRatios,
): BarOverrun | undefined {
	const estimate = unreasoned(body, { rate, growth })
	if (estimate === undefined || rate === undefined) return undefined
	const bar = declared_lines_bar({ rate, growth })

	return bar !== undefined && estimate.lines > bar ? { estimate, rate, bar } : undefined
}

// The counts against the size bar, shared by the filing refusal and `backlog:next`'s offer note.
function overrun_text(overrun: BarOverrun, growth?: SizeRatios): string {
	const { estimate, rate, bar } = overrun
	const minutes = Math.round(projected_minutes(estimate, rate, growth))
	const measured = `${rate.median.toFixed(1)} implement min / 100 lines over ${String(rate.lanes)} lane(s)`
	const limit = `the ${String(BAR_MINUTES)}-minute size bar (${String(BAR_BUDGETS)} × the ${String(IMPLEMENT_BUDGET)}-minute implement budget: at most ${String(bar)} declared line(s))`

	return `${exceeded(estimate, { rate, growth })} and projects ${String(minutes)} implement minute(s) at ${measured}, over ${limit}`
}

// The estimate over the size bar — the filing refuses it; `backlog:next` offers it with a note and the
// lane's `lane:plan` answers `split` on it (joshuafolkken/kit#7074).
function over_budget(
	body: string,
	rate: ImplementRate | undefined,
	growth?: SizeRatios,
): SizeMeasurement | undefined {
	return bar_overrun(body, rate, growth)?.estimate
}

// The note on an estimate over the size bar, or `undefined` within it.
function budget_note(
	body: string,
	rate: ImplementRate | undefined,
	growth?: SizeRatios,
): string | undefined {
	const overrun = bar_overrun(body, rate, growth)

	return overrun === undefined ? undefined : overrun_text(overrun, growth)
}

function budget_problem(
	body: string,
	rate: ImplementRate | undefined,
	growth?: SizeRatios,
): string | undefined {
	const note = budget_note(body, rate, growth)

	return note === undefined
		? undefined
		: `${note} — split it into children each within the bar or declare ${size_estimate_target.reason_hint()}; split-assessment.md → "${split_assess.QUESTION_SECTION}"`
}

function guide_refusal(
	body: string,
	route: string | undefined,
	rates: SizeRates,
): string | undefined {
	const estimate = over_guide(body, route, rates)

	return estimate === undefined ? undefined : refusal(estimate, rates)
}

// The filing refusal for an estimate over the cap, else over the size bar at `rate`, else over the
// guide. A projection within the cap, the bar and the guide is never refused (joshuafolkken/kit#9186).
// A missing or malformed estimate is `problems`' refusal, not this one.
function guide_problem(
	body: string,
	route: string | undefined,
	rates: SizeRates = {},
): string | undefined {
	const over = over_cap(body, route, rates)

	if (over !== undefined) return cap_refusal(over, rates)

	return budget_problem(body, rates.rate, rates.growth) ?? guide_refusal(body, route, rates)
}

// The declared estimate a tests-included count is compared with: `undefined` also for an estimate
// filed excluding tests (joshuafolkken/kit#8589), which counts a different thing — the guide applies.
function comparable_size(body: string): SizeMeasurement | undefined {
	const is_excluding = issue_body_keys.excludes_tests(declared_size(body))

	return is_excluding ? undefined : parse(body)
}

// The declared file count, or `undefined` when there is no estimate or it does not parse.
function declared_files(body: string): number | undefined {
	return parse(body)?.files
}

const size_estimate = {
	budget_note,
	capped,
	comparable_size,
	declared,
	declared_files,
	declared_lines_bar,
	declared_size: parse,
	exceeded,
	guide_problem,
	is_epic,
	over_budget,
	over_cap,
	over_guide,
	problems,
	projected_minutes,
	reason_hint: size_estimate_target.reason_hint,
	restated,
	route_of,
	split_over_guide,
	stated_line,
}

export { size_estimate }
