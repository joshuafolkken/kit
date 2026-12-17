import type { LedgerLine } from '#scripts/hooks/hook-ledger-read'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'

// joshuafolkken/kit#9568: one standing weekly measurement Issue replaces a measurement Issue per rule
// change. A pull request that changes a rule comments one prospect line on that Issue; once a week
// `josh measure:weekly` reads them beside the hook ledger's refusals and posts one comment. This
// module is the comment's pure half: the prospects, last week's counts and the text.

type Expectation = 'decrease' | 'zero'

interface Prospect {
	line: string
	rule: string
	expectation: Expectation
}

interface DatedBody {
	body: string
	created_at: string
}

type Counts = Readonly<Record<string, number>>

interface WeeklyReport {
	date: string
	counts: Counts
	previous: Counts | undefined
	prospects: ReadonlyArray<Prospect>
	rule_value: string
}

const MS_PER_DAY = 86_400_000
// A prospect is read for four weekly comments after it is posted, then left behind.
const PROSPECT_WINDOW_DAYS = 28
const PROSPECT_PATTERN = /^- 見込み: `(?<rule>[^`]+)` (?<expectation>減る|0)(?:\s|$)/u
const ZERO_TOKEN = '0'
const COUNTS_MARKER = 'josh:measure-weekly'
const COUNTS_PATTERN = /<!-- josh:measure-weekly (?<json>\{.*\}) -->/u
const counts_schema = z.record(z.string(), z.number())
const NONE = 'なし'
const NO_VALUE = '—'

function prospect_of(line: string): Prospect | undefined {
	const trimmed = line.trim()
	const groups = PROSPECT_PATTERN.exec(trimmed)?.groups

	if (groups === undefined) return undefined

	return {
		line: trimmed,
		rule: groups['rule'] ?? '',
		expectation: groups['expectation'] === ZERO_TOKEN ? 'zero' : 'decrease',
	}
}

function is_recent(comment: DatedBody, now: Date): boolean {
	return now.getTime() - Date.parse(comment.created_at) <= PROSPECT_WINDOW_DAYS * MS_PER_DAY
}

// A weekly comment echoes the unmet prospect lines; it is output, never a prospect source, so a
// prospect is not read back from it the next week.
function is_prospect_source(comment: DatedBody, now: Date): boolean {
	return is_recent(comment, now) && !comment.body.includes(COUNTS_MARKER)
}

// Every prospect line in the window's comments other than the weekly ones, each line once.
function prospects_of(comments: ReadonlyArray<DatedBody>, now: Date): Array<Prospect> {
	const recent = comments.filter((comment) => is_prospect_source(comment, now))
	const lines = recent.flatMap((comment) => comment.body.split('\n'))
	const prospects = lines
		.map((line) => prospect_of(line))
		.filter((prospect) => prospect !== undefined)

	return [...new Map(prospects.map((prospect) => [prospect.line, prospect])).values()]
}

// The counts the latest weekly comment recorded, or `undefined` before the first.
function previous_counts(comments: ReadonlyArray<DatedBody>): Counts | undefined {
	const recorded = comments.map((comment) => COUNTS_PATTERN.exec(comment.body)?.groups?.['json'])
	const latest = recorded.findLast((json) => json !== undefined)

	return latest === undefined ? undefined : json_value.parse_with(latest, counts_schema)
}

// Refusals per rule, summed over the hooks that name it; a demoted notice is not a refusal.
function counts_of(lines: ReadonlyArray<LedgerLine>): Counts {
	const counts: Record<string, number> = {}

	for (const line of lines) if (!line.is_notice) counts[line.rule] = (counts[line.rule] ?? 0) + 1

	return counts
}

// A `zero` prospect falls short on any refusal; a `decrease` one on a count no lower than last
// week's, unless it is already 0.
function is_unmet(prospect: Prospect, current: number, previous: number | undefined): boolean {
	if (current === 0) return false
	if (prospect.expectation === 'zero') return true

	return previous !== undefined && current >= previous
}

function value_text(value: number | undefined): string {
	return value === undefined ? NO_VALUE : String(value)
}

function unmet_line(prospect: Prospect, report: WeeklyReport): string {
	const current = String(report.counts[prospect.rule] ?? 0)
	const previous = value_text(report.previous?.[prospect.rule])

	return `${prospect.line} → 今週 ${current}（前週 ${previous}）`
}

// The prospect lines that fell short, each with this week's and last week's counts, or `NONE`.
function unmet_lines(report: WeeklyReport): Array<string> {
	const unmet = report.prospects.filter((prospect) =>
		is_unmet(prospect, report.counts[prospect.rule] ?? 0, report.previous?.[prospect.rule]),
	)

	return unmet.length === 0 ? [NONE] : unmet.map((prospect) => unmet_line(prospect, report))
}

function comparison_row(rule: string, report: WeeklyReport): string {
	const current = report.counts[rule] ?? 0
	const previous = report.previous?.[rule]
	const change = previous === undefined ? NO_VALUE : String(current - previous)
	const cell = rule.split('|').join(String.raw`\|`)

	return `| ${cell} | ${value_text(previous)} | ${String(current)} | ${change} |`
}

// Every rule either week refused, most refusals this week first.
function comparison_lines(report: WeeklyReport): Array<string> {
	const rules = [...new Set([...Object.keys(report.counts), ...Object.keys(report.previous ?? {})])]
	const sorted = rules.toSorted(
		(left, right) => (report.counts[right] ?? 0) - (report.counts[left] ?? 0),
	)

	return [
		'| 規則 | 前週 | 今週 | 差 |',
		'| --- | --- | --- | --- |',
		...sorted.map((rule) => comparison_row(rule, report)),
	]
}

function comment_of(report: WeeklyReport): string {
	return [
		`## 週次計測 ${report.date}`,
		'',
		'### 見込みどおり減らなかった規則',
		'',
		...unmet_lines(report),
		'',
		'### 前週との比較（`pnpm josh hook:ledger --period 7` の拒否回数）',
		'',
		...comparison_lines(report),
		'',
		'<details><summary><code>pnpm josh rule:value</code></summary>',
		'',
		'```text',
		report.rule_value.trimEnd(),
		'```',
		'',
		'</details>',
		'',
		`<!-- ${COUNTS_MARKER} ${JSON.stringify(report.counts)} -->`,
	].join('\n')
}

const measure_weekly = {
	comment_of,
	counts_of,
	previous_counts,
	prospects_of,
}

export { measure_weekly }
export type { Counts, DatedBody, Prospect, WeeklyReport }
