import { issue_body_keys } from './issue-body-keys'
import { has_label_name, PRIORITY_CRITICAL_LABEL, PRIORITY_HIGH_LABEL } from './issue-labels'
import { issue_template_section } from './issue-template-section'
import { markdown_section } from './markdown-section'

// joshuafolkken/kit#4383: the priority `josh issue:file` applies, read from the body's one priority
// declaration under its background heading (`issue-template.md` holds the criteria). An urgent or high
// declaration must name its basis, so neither label is applied on a bare word. A security-finding or
// caused-park line sets a high floor (joshuafolkken/kit#4767), and so do cause-loss lines summing to
// `LOSS_HIGH_MINUTES` (joshuafolkken/kit#4960): each recurrence appends one, so their sum is time the
// cause lost for certain. A declaration below the floor is refused, and a body that declares none is
// filed at it. A run-time-shortening Issue's share of the median lane time sets neither a floor nor a
// refusal (joshuafolkken/kit#4928), and its causing-lane minutes, one lane's estimate, only rank it. A
// priority label the filer typed (`kickoff new critical`) wins: the body is then not judged at all.

type PriorityLevel = 'critical' | 'high' | 'normal'

interface LevelParser {
	pattern: RegExp
	level: PriorityLevel
	accepts: (basis: string) => boolean
}

// A background line that sets a floor or ranks, its well-formed shape, and the refusal for a malformed one.
interface FloorLine {
	prefix: string
	accepts: (line: string) => boolean
	problem: string
}

// An interrupt-filing condition number (`wip-cap.md`); a reduction is no basis (joshuafolkken/kit#4928).
const CRITICAL_BASIS = /条件 ?[1-3]/u
const PLACEHOLDER = /^<.*>$/u
// The summed cause-loss minutes that set the high floor; provisional, tuned from use.
const LOSS_HIGH_MINUTES = 30
const LEVELS: ReadonlyArray<PriorityLevel> = ['normal', 'high', 'critical']
const RAISED_LEVELS: ReadonlySet<PriorityLevel> = new Set(['high', 'critical'])
const LABELS: Readonly<Record<PriorityLevel, string | undefined>> = {
	critical: PRIORITY_CRITICAL_LABEL,
	high: PRIORITY_HIGH_LABEL,
	normal: undefined,
}
// The criteria a priority refusal points at, and the table that gives each background line its shape.
const PRIORITY_POINTER = issue_template_section.pointer('priority')
const DECLARATIONS_POINTER = issue_template_section.pointer('declarations')
const HIGH_DECLARATION = '高（セキュリティ … / 原因の park … / 原因の損失 …）'

// The keys, lines and refusals below read the session language at use, not import: it may change
// after import (joshuafolkken/kit#9800).
function background_heading(): string {
	return issue_body_keys.heading('background')
}

function declaration_prefix(): string {
	return issue_body_keys.prefix('priority')
}

function normal_line(): string {
	return issue_body_keys.line('priority', 'normal')
}

function lane_prefix(): string {
	return issue_body_keys.prefix('cause_lane')
}

// The minutes one cause of an overrun lost, ranked ahead of its causing lane's (joshuafolkken/kit#4861).
function cause_prefix(): string {
	return issue_body_keys.prefix('cause_loss')
}

function security_prefix(): string {
	return issue_body_keys.prefix('security')
}

function park_prefix(): string {
	return issue_body_keys.prefix('cause_park')
}

// Queues the Issue behind every undeclared one of its pool (joshuafolkken/kit#5310).
function order_prefix(): string {
	return issue_body_keys.prefix('order')
}

function last_order_line(): string {
	return issue_body_keys.line('order', 'last')
}

function basis_pattern(level: 'critical' | 'high'): RegExp {
	return new RegExp(`^${issue_body_keys.line('priority', level)}（(?<basis>.*)）$`, 'u')
}

// The minutes are the lane's net time (`josh lane:net`), the number its Issue.
function lane_line_pattern(): RegExp {
	return new RegExp(String.raw`^${lane_prefix()} (?<minutes>\d+(?:\.\d+)?) 分（#[1-9]\d*）$`, 'u')
}

function cause_line_pattern(): RegExp {
	return new RegExp(String.raw`^${cause_prefix()} (?<minutes>\d+(?:\.\d+)?) 分$`, 'u')
}

function park_line_pattern(): RegExp {
	return new RegExp(String.raw`^${park_prefix()} #(?<issue>[1-9]\d*)$`, 'u')
}

function declaration_problem(): string {
	return `declare at most one priority under \`${background_heading()}\`: \`${issue_body_keys.line('priority', 'critical')}（条件 <1-3>）\`, \`${issue_body_keys.line('priority', 'high')}（<根拠>）\` or \`${normal_line()}\` — an urgent one names its condition, a high one its basis (${PRIORITY_POINTER})`
}

function lane_problem(): string {
	return `state a causing lane under \`${background_heading()}\` as \`${lane_prefix()} <分> 分（#<N>）\` — the lane's net minutes from \`josh lane:net <N>\` (${DECLARATIONS_POINTER})`
}

function cause_problem(): string {
	return `state a cause's lost minutes under \`${background_heading()}\` as \`${cause_prefix()} <分> 分\` (${DECLARATIONS_POINTER})`
}

function security_problem(): string {
	return `state a security finding under \`${background_heading()}\` as \`${security_prefix()} <迂回される gate・ガード・権限>\` (${DECLARATIONS_POINTER})`
}

function park_problem(): string {
	return `state a caused park under \`${background_heading()}\` as \`${park_prefix()} #<N>\` — the Issue the defect parked or whose run it stopped (${DECLARATIONS_POINTER})`
}

function last_problem(): string {
	return `\`${last_order_line()}\` queues this Issue last, and an urgent or high priority runs it first — keep one of the two (${PRIORITY_POINTER})`
}

function unfenced_lines(body: string, heading: string): ReadonlyArray<string> {
	const section = markdown_section.section_lines(body, heading).join('\n')

	return markdown_section.unfenced_lines(section).map((line) => line.trim())
}

function has_basis(basis: string): boolean {
	const trimmed = basis.trim()

	return trimmed.length > 0 && !PLACEHOLDER.test(trimmed)
}

function has_critical_basis(basis: string): boolean {
	return CRITICAL_BASIS.test(basis)
}

function parsers(): ReadonlyArray<LevelParser> {
	return [
		{ pattern: basis_pattern('critical'), level: 'critical', accepts: has_critical_basis },
		{ pattern: basis_pattern('high'), level: 'high', accepts: has_basis },
	]
}

function parsed_level(parser: LevelParser, line: string): PriorityLevel | undefined {
	const basis = parser.pattern.exec(line)?.groups?.['basis'] ?? ''

	return parser.accepts(basis) ? parser.level : undefined
}

// The level one declaration line states, or `undefined` when it is malformed or names no basis.
function level_of(line: string): PriorityLevel | undefined {
	if (line === normal_line()) return 'normal'
	const parser = parsers().find((entry) => entry.pattern.test(line))

	return parser === undefined ? undefined : parsed_level(parser, line)
}

function background_lines(body: string, prefix: string): ReadonlyArray<string> {
	return unfenced_lines(body, background_heading()).filter((line) => line.startsWith(prefix))
}

// `normal` when the body declares nothing, `undefined` when it declares more than one line or a bad one.
function declared_level(body: string): PriorityLevel | undefined {
	const lines = background_lines(body, declaration_prefix())

	if (lines.length === 0) return 'normal'

	return lines.length === 1 ? level_of(lines[0] ?? '') : undefined
}

// Repeated local declarations name every stopped Issue; examples and unsafe numbers never write.
function parked_issues(body: string): ReadonlyArray<string> {
	const pattern = park_line_pattern()
	const issues = background_lines(body, park_prefix())
		.map((line) => pattern.exec(line)?.groups?.['issue'])
		.filter((issue): issue is string => issue !== undefined && Number.isSafeInteger(Number(issue)))

	return [...new Set(issues)]
}

// A floor or rank line whose well-formed shape is `pattern`.
function pattern_line(prefix: string, pattern: RegExp, refusal: string): FloorLine {
	return { prefix, accepts: (line) => pattern.test(line), problem: refusal }
}

// Read for ranking, not a floor: one lane's estimate (joshuafolkken/kit#4960).
function lane_rank_line(): FloorLine {
	return pattern_line(lane_prefix(), lane_line_pattern(), lane_problem())
}

// Its sum ranks and sets the high floor; a malformed one would count as undeclared without a word.
function cause_rank_line(): FloorLine {
	return pattern_line(cause_prefix(), cause_line_pattern(), cause_problem())
}

function security_floor_line(): FloorLine {
	const prefix = security_prefix()

	return {
		prefix,
		accepts: (line) => has_basis(line.slice(prefix.length)),
		problem: security_problem(),
	}
}

// H and I of `issue-template.md`'s criteria: either line ranks the Issue high.
function high_floor_lines(): ReadonlyArray<FloorLine> {
	return [security_floor_line(), pattern_line(park_prefix(), park_line_pattern(), park_problem())]
}

// The refusal for the first floor or rank line written in the wrong shape, or `undefined`.
function malformed_problem(body: string): string | undefined {
	return [lane_rank_line(), cause_rank_line(), ...high_floor_lines()].find((entry) =>
		background_lines(body, entry.prefix).some((line) => !entry.accepts(line)),
	)?.problem
}

// The minutes each background line of `prefix` declares in `pattern`'s shape.
function declared_minutes(body: string, prefix: string, pattern: RegExp): ReadonlyArray<number> {
	return background_lines(body, prefix)
		.map((line) => Number(pattern.exec(line)?.groups?.['minutes']))
		.filter((value) => Number.isFinite(value))
}

// The cause-loss lines summed, as each recurrence appends one (joshuafolkken/kit#4928).
function cause_loss_minutes(body: string): number {
	return declared_minutes(body, cause_prefix(), cause_line_pattern()).reduce(
		(sum, value) => sum + value,
		0,
	)
}

function is_marked(body: string): boolean {
	return high_floor_lines().some((entry) => background_lines(body, entry.prefix).length > 0)
}

function has_loss_floor(body: string): boolean {
	return cause_loss_minutes(body) >= LOSS_HIGH_MINUTES
}

// The lowest level the Issue may declare: high when it marks a security finding or a caused park, or
// its cause lost `LOSS_HIGH_MINUTES` or more.
function floor_of(body: string): PriorityLevel {
	return is_marked(body) || has_loss_floor(body) ? 'high' : 'normal'
}

// What sets the body's high floor, named in the refusal of a declaration below it.
function floor_reason(body: string): string {
	const loss = `the cause-loss lines' sum of ${String(cause_loss_minutes(body))} minutes (${String(LOSS_HIGH_MINUTES)} or more)`
	const reasons = [
		is_marked(body) ? 'the security finding or caused park' : undefined,
		has_loss_floor(body) ? loss : undefined,
	]

	return reasons.filter((reason) => reason !== undefined).join(' and ')
}

// The longest causing lane the body declares, in minutes; `0` when it declares none.
function lane_minutes(body = ''): number {
	return Math.max(0, ...declared_minutes(body, lane_prefix(), lane_line_pattern()))
}

// The minutes the body's cause lost, the rank backlog ordering reads: its cause-loss lines summed,
// else its causing lane, whose net time bounds the loss from above; `0` when it declares neither.
function lost_minutes(body = ''): number {
	const cause = cause_loss_minutes(body)

	return cause > 0 ? cause : lane_minutes(body)
}

// The level the Issue is filed at: its declaration, else its floor.
function filed_level(body: string): PriorityLevel | undefined {
	return background_lines(body, declaration_prefix()).length === 0
		? floor_of(body)
		: declared_level(body)
}

function is_typed(labels: ReadonlyArray<string>): boolean {
	return (
		has_label_name(labels, PRIORITY_CRITICAL_LABEL) || has_label_name(labels, PRIORITY_HIGH_LABEL)
	)
}

function labelled_level(labels: ReadonlyArray<string>): PriorityLevel {
	if (has_label_name(labels, PRIORITY_CRITICAL_LABEL)) return 'critical'

	return has_label_name(labels, PRIORITY_HIGH_LABEL) ? 'high' : 'normal'
}

// The label that raises an open Issue to its filed level or its floor, whichever ranks higher — a
// cause-loss line appended after filing can lift the floor past the declaration — or `undefined` when
// its labels already rank it there. `josh issue:priority` reads it (joshuafolkken/kit#6757).
function raise_label(labels: ReadonlyArray<string>, body: string): string | undefined {
	const filed = LEVELS.indexOf(filed_level(body) ?? 'normal')
	const rank = Math.max(filed, LEVELS.indexOf(floor_of(body)))

	if (LEVELS.indexOf(labelled_level(labels)) >= rank) return undefined

	return LABELS[LEVELS[rank] ?? 'normal']
}

function floor_problem(body: string, level: PriorityLevel): string | undefined {
	const floor = floor_of(body)

	if (LEVELS.indexOf(level) >= LEVELS.indexOf(floor)) return undefined

	return `${floor_reason(body)} ranks this Issue \`${floor}\`, above its declared \`${level}\` — declare \`${declaration_prefix()} ${HIGH_DECLARATION}\`, or drop the declaration to file at the floor (${PRIORITY_POINTER})`
}

// Whether the body declares `last_order_line()`; any other value is no declaration.
function is_last(body = ''): boolean {
	return background_lines(body, order_prefix()).includes(last_order_line())
}

// The refusal for a body that queues itself last and is filed urgent or high as well, by its
// declaration or its floor, or `undefined`. `josh issue:lint` reads it, so `josh issue:file` does too.
function order_problem(body: string): string | undefined {
	return is_last(body) && RAISED_LEVELS.has(filed_level(body) ?? 'normal')
		? last_problem()
		: undefined
}

// Why the filing is refused for its priority, or `undefined`. `typed` is the `--label` list; a typed
// label is refused only beside a run-last line, as the body's own raise is `order_problem`'s.
function problem(body: string, typed: ReadonlyArray<string>): string | undefined {
	if (is_typed(typed)) return is_last(body) ? last_problem() : undefined
	const level = filed_level(body)

	if (level === undefined) return declaration_problem()

	return malformed_problem(body) ?? floor_problem(body, level)
}

// The labels a new Issue is filed with — the filed level's label added unless one was typed.
function with_label(labels: ReadonlyArray<string>, body: string): ReadonlyArray<string> {
	const label = LABELS[filed_level(body) ?? 'normal']

	if (label === undefined || is_typed(labels)) return labels

	return [...labels, label]
}

const issue_priority = {
	CRITICAL_BASIS,
	LABELS,
	LOSS_HIGH_MINUTES,
	cause_prefix,
	lane_prefix,
	declared_level,
	floor_of,
	is_last,
	is_typed,
	lane_minutes,
	lost_minutes,
	order_problem,
	parked_issues,
	problem,
	raise_label,
	with_label,
}

export type { PriorityLevel }
export { issue_priority }
