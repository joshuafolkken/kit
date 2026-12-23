import { issue_cite } from '#scripts/issue/issue-cite'

// The review-finding line's grammar, its category vocabulary and the aggregation over it — the single
// place all three are defined. A `/code-review` round's findings evaporated
// the moment they were fixed, so no one could say which category recurred. They now land in the local,
// uncommitted review record store (`review-record-store.ts`, joshuafolkken/kit#9509) under a distinct
// `- rf:` prefix so `observation-ledger-line.ts`'s `- k:` grammar never treats them as its own.

// **The interaction review writes the same grammar under its own prefix** (joshuafolkken/kit#4276), so
// its round is told apart from `/code-review`'s by the merge gate, and its findings stay out of the
// `/code-review` tally a reader compares rounds by.
const PREFIX = { code: '- rf:', interaction: '- ri:' } as const
const FIELD_SEPARATOR = ' | '
const FIELD_COUNT = 5
// **The disposition is a sixth field, written only when given** (joshuafolkken/kit#5286): a line
// written before it existed keeps its five and reads as a finding with no disposition.
const DISPOSED_FIELD_COUNT = FIELD_COUNT + 1
// **The finding's kind is a seventh, written only when given** (joshuafolkken/kit#7886); a line with a
// kind but no disposition holds the sixth with `NO_DISPOSITION`, which reads as no disposition.
const KIND_FIELD_COUNT = DISPOSED_FIELD_COUNT + 1
const NO_DISPOSITION = '-'
const ISSUE_FIELD_INDEX = FIELD_COUNT - 1
const SEVERITY_FIELD_INDEX = 1
const DATE_FIELD_INDEX = 3
// **A code round written to the issue's file opens with a boundary line** (joshuafolkken/kit#5359):
// the ledger is append-only, so a stopped round's unfixed lines stay, and `josh review:round2` reads
// only the lines after the issue's last boundary. Its own prefix keeps it out of every `- rf:` reader.
const ROUND_PREFIX = '- rb:'
const ROUND_ISSUE_FIELD_INDEX = 1

// The nine review-rubric categories, as slugs (`prompts/review-rubric.md` → "Review categories"). A
// finding's category must be one of these so the aggregate stays countable rather than free text.
const CATEGORIES = [
	'bug-risks',
	'security',
	'performance',
	'project-conventions',
	'i18n',
	'tests',
	'comments',
	'assumptions',
	'confidence',
] as const

const SEVERITIES = ['high', 'medium', 'low'] as const

// What became of a finding: fixed in this tree, a verified false positive, left to another issue, or
// dropped with a PR-body note (joshuafolkken/kit#9475). Only the first two close it for `josh
// review:round2`, so a dropped High or Medium stays open and a dropped Low gates nothing.
const CLOSING_DISPOSITIONS = ['fixed', 'false-positive'] as const
const DISPOSITION_PATTERN = /^(?:fixed|false-positive|dropped|(?:filed|deferred):#[1-9]\d*)$/u
const DISPOSITION_SEPARATOR = ' '

// The sentinel a zero-finding round writes, so "a round ran and found nothing" is a recorded line
// rather than an absent one — the count's denominator survives.
const NONE = 'none'
const NO_FILE = '-'

type Category = (typeof CATEGORIES)[number]
type Severity = (typeof SEVERITIES)[number]
type LineKind = keyof typeof PREFIX

interface Finding {
	category: Category
	severity: Severity
	file: string
	disposition?: string
	kind?: string
}

interface DisposedSpec {
	disposition: string | undefined
	spec: string
}

interface CategoryCount {
	category: string
	count: number
}

type SeverityCount = { category: string } & Record<Severity, number>

function is_category(value: string): value is Category {
	return (CATEGORIES as ReadonlyArray<string>).includes(value)
}

function is_severity(value: string): value is Severity {
	return (SEVERITIES as ReadonlyArray<string>).includes(value)
}

// A file field is valid only when it is non-empty and carries no field separator — a ` | ` inside it
// would split into an extra field the reader counts as malformed and drops from the tally, so the
// writer refuses it here where the separator is defined rather than letting it ride into the ledger.
function is_valid_file(file: string): boolean {
	return file.length > 0 && !file.includes(FIELD_SEPARATOR)
}

function is_disposition(value: string): boolean {
	return DISPOSITION_PATTERN.test(value)
}

function is_closing(disposition: string | undefined): boolean {
	return (CLOSING_DISPOSITIONS as ReadonlyArray<string | undefined>).includes(disposition)
}

// A positional's leading disposition — `fixed <spec>`, `filed:#12 <spec>` — split from the spec it
// marks. The token the reviewer already writes before a finding it fixed, so one grammar serves both.
function split_disposition(positional: string): DisposedSpec {
	const end = positional.indexOf(DISPOSITION_SEPARATOR)
	const head = end === -1 ? '' : positional.slice(0, end)

	if (!is_disposition(head)) return { disposition: undefined, spec: positional }

	return { disposition: head, spec: positional.slice(end + DISPOSITION_SEPARATOR.length) }
}

// A branch that names no issue is cited by its name (joshuafolkken/kit#10079).
function issue_field(issue: number | string): string {
	return typeof issue === 'number' ? issue_cite.plain_for('github', issue) : issue
}

function line_of(fields: ReadonlyArray<string>, kind: LineKind): string {
	return `${PREFIX[kind]}${fields.join(FIELD_SEPARATOR)}`
}

// The optional trailing fields: none, the disposition, or the disposition (or its placeholder) and kind.
function trailing_fields(finding: Finding): ReadonlyArray<string> {
	if (finding.kind !== undefined) return [finding.disposition ?? NO_DISPOSITION, finding.kind]

	return finding.disposition === undefined ? [] : [finding.disposition]
}

function finding_line(
	finding: Finding,
	date: string,
	issue: number,
	kind: LineKind = 'code',
): string {
	const fields = [finding.category, finding.severity, finding.file, date, issue_field(issue)]

	return line_of([...fields, ...trailing_fields(finding)], kind)
}

// **A zero-finding round records `none`, not nothing.** Reading its absence as "no findings" would
// merge the round that found nothing with the round nobody recorded, which is the exact confusion the
// ledger exists to end.
function zero_round_line(date: string, issue: number | string, kind: LineKind = 'code'): string {
	return line_of([NONE, NONE, NO_FILE, date, issue_field(issue)], kind)
}

function is_finding_line(line: string, kind: LineKind = 'code'): boolean {
	return line.trimStart().startsWith(PREFIX[kind])
}

function fields_of(line: string, kind: LineKind = 'code'): ReadonlyArray<string> {
	return line.trimStart().slice(PREFIX[kind].length).split(FIELD_SEPARATOR)
}

// The line's fields, or `undefined` for a malformed one — five, six with a disposition, seven with a
// kind.
function well_formed_fields(
	line: string,
	kind: LineKind = 'code',
): ReadonlyArray<string> | undefined {
	const fields = fields_of(line, kind)

	return fields.length >= FIELD_COUNT && fields.length <= KIND_FIELD_COUNT ? fields : undefined
}

function category_of(line: string): string | undefined {
	return well_formed_fields(line)?.[0]
}

function increment(counts: Map<string, number>, category: string): void {
	counts.set(category, (counts.get(category) ?? 0) + 1)
}

// The category a line contributes to the tally, or `undefined` for a non-finding line and for the
// `none` zero-round sentinel — which is a marker, not a category, and counted by `zero_round_count`.
function finding_category(line: string): string | undefined {
	if (!is_finding_line(line)) return undefined

	const category = category_of(line)

	return category === NONE ? undefined : category
}

function tally(content: string): Map<string, number> {
	const counts = new Map<string, number>()

	for (const line of content.split('\n')) {
		const category = finding_category(line)

		if (category !== undefined) increment(counts, category)
	}

	return counts
}

// Every real finding's category paired with its count, most frequent first, ties broken by name.
function category_counts(content: string): ReadonlyArray<CategoryCount> {
	return [...tally(content)]
		.map(([category, count]) => ({ category, count }))
		.toSorted(
			(left, right) => right.count - left.count || left.category.localeCompare(right.category),
		)
}

// A well-formed `- rf:` line's fields when it is dated on or after `since` — a `YYYY-MM-DD`, which
// sorts as text — or `undefined`. An empty `since` admits every date.
function dated_fields(line: string, since: string): ReadonlyArray<string> | undefined {
	if (!is_finding_line(line)) return undefined

	const fields = well_formed_fields(line)

	return fields !== undefined && (fields[DATE_FIELD_INDEX] ?? '') >= since ? fields : undefined
}

// A real finding's category and severity; `undefined` for the `none` sentinel or an unknown severity.
function graded(fields: ReadonlyArray<string>): [string, Severity] | undefined {
	const [category = NONE, severity = NONE] = fields

	return category !== NONE && is_severity(severity) ? [category, severity] : undefined
}

function add_severity(counts: Map<string, SeverityCount>, fields: ReadonlyArray<string>): void {
	const pair = graded(fields)

	if (pair === undefined) return

	const [category, severity] = pair
	const entry = counts.get(category) ?? { category, high: 0, medium: 0, low: 0 }

	entry[severity] += 1
	counts.set(category, entry)
}

function medium_up(entry: SeverityCount): number {
	return entry.high + entry.medium
}

function by_weight(left: SeverityCount, right: SeverityCount): number {
	return (
		medium_up(right) - medium_up(left) ||
		right.low - left.low ||
		left.category.localeCompare(right.category)
	)
}

// Each category's findings dated on or after `since`, split by severity — the medium-and-up total
// first, since that is what starts a fix round — then low, ties broken by name.
function severity_counts(content: string, since: string): ReadonlyArray<SeverityCount> {
	const counts = new Map<string, SeverityCount>()

	for (const line of content.split('\n')) {
		const fields = dated_fields(line, since)

		if (fields !== undefined) add_severity(counts, fields)
	}

	return [...counts.values()].toSorted(by_weight)
}

// The number of rounds that recorded zero findings on or after `since` — the denominator half that a
// bare category count cannot show.
function zero_round_count(content: string, since = ''): number {
	return content.split('\n').filter((line) => dated_fields(line, since)?.[0] === NONE).length
}

// Each real finding's kind dated on or after `since`, `undefined` for one written without — one entry
// per finding, so the share with a kind is countable (`review-finding-kind.ts`).
function dated_kinds(content: string, since = ''): ReadonlyArray<string | undefined> {
	return content
		.split('\n')
		.map((line) => dated_fields(line, since))
		.filter((fields) => fields !== undefined && fields[0] !== NONE)
		.map((fields) => fields?.[DISPOSED_FIELD_COUNT])
}

// The issue a finding line is keyed to — its fifth field, the `#<N>` token — or `undefined` for a
// non-finding or malformed line. The record check reads this to ask whether a given issue's round was
// recorded at all.
function issue_of(line: string, kind: LineKind): string | undefined {
	return well_formed_fields(line, kind)?.[ISSUE_FIELD_INDEX]
}

interface DisposedLine {
	severity: string
	disposition: string | undefined
}

// One issue's `- rf:` lines, each with its severity and disposition — `undefined` disposition for a
// line written without one. `josh review:round2` reads round 1's closure from this.
function issue_dispositions(
	content: string,
	issue: number,
	kind: LineKind = 'code',
): ReadonlyArray<DisposedLine> {
	const target = issue_field(issue)

	return content
		.split('\n')
		.filter((line) => is_finding_line(line, kind) && issue_of(line, kind) === target)
		.map((line) => well_formed_fields(line, kind) ?? [])
		.map((fields) => ({
			severity: fields[SEVERITY_FIELD_INDEX] ?? NONE,
			disposition: fields[FIELD_COUNT] === NO_DISPOSITION ? undefined : fields[FIELD_COUNT],
		}))
}

function round_line(date: string, issue: number): string {
	return `${ROUND_PREFIX}${[date, issue_field(issue)].join(FIELD_SEPARATOR)}`
}

function is_round_line(line: string, target: string): boolean {
	const trimmed = line.trimStart()

	if (!trimmed.startsWith(ROUND_PREFIX)) return false

	const fields = trimmed.slice(ROUND_PREFIX.length).split(FIELD_SEPARATOR)

	return fields[ROUND_ISSUE_FIELD_INDEX] === target
}

// The content after the issue's last round boundary — the whole content when it has none, as a ledger
// written before the boundary existed does.
function latest_round(content: string, issue: number): string {
	const target = issue_field(issue)
	const lines = content.split('\n')

	return lines.slice(lines.findLastIndex((line) => is_round_line(line, target)) + 1).join('\n')
}

// **A `none` zero-round line counts as recorded, exactly like a real finding line does.** The gate
// asks whether the round was recorded, not whether it found anything — reading the issue field, which
// a zero-finding line carries too, is what keeps a clean round's single line from reading as "nobody
// recorded this".
function has_issue_record(content: string, issue: number, kind: LineKind = 'code'): boolean {
	const target = issue_field(issue)

	return content
		.split('\n')
		.some((line) => is_finding_line(line, kind) && issue_of(line, kind) === target)
}

const review_finding_ledger = {
	CATEGORIES,
	category_counts,
	dated_kinds,
	finding_line,
	has_issue_record,
	is_category,
	is_closing,
	is_finding_line,
	is_severity,
	is_valid_file,
	issue_dispositions,
	latest_round,
	round_line,
	SEVERITIES,
	severity_counts,
	split_disposition,
	zero_round_count,
	zero_round_line,
}

export type { CategoryCount, DisposedLine, Finding, LineKind, SeverityCount }
export { review_finding_ledger }
