import { run_record_path } from '#scripts/josh/run-record-path'
import { defect_escape, type EscapeClass } from './defect-escape'
import { defect_origin_line } from './defect-origin-line'

// Defects grouped by the pull request each one's origin line names: how many per pull request, per
// change kind, and per area of the tree it touched, plus how many each pull request that added a
// mechanism drew within a week of merging. Read from the bodies and the pull requests' files only,
// so nothing here asks for a judgement.

const WEEK_DAYS = 7
const MS_PER_DAY = 86_400_000
const WEEK_MS = WEEK_DAYS * MS_PER_DAY
const SCRIPTS_ROOT = 'scripts'
// `scripts/<dir>` — the two leading segments of a path under `scripts/`.
const SCRIPT_AREA_DEPTH = 2
const ROOT_AREA = '(root)'
const UNREAD_AREA = '(pull request not read)'
const TEST_FILE = /\.(?:test|e2e)\.ts$|\.snap$/u

type ChangeKind = 'add' | 'fix' | 'remove'

interface ReportIssue {
	number: number
	created_at: string
	body: string
}

interface PrFile {
	filename: string
	status: string
	additions: number
	deletions: number
}

interface OriginPr {
	pr: number
	merged_at: string
	kind: ChangeKind
	areas: ReadonlyArray<string>
}

interface Attributed {
	issue: ReportIssue
	pr: number
}

interface DefectReport {
	by_pr: ReadonlyMap<number, number>
	by_kind: ReadonlyMap<string, number>
	by_area: ReadonlyMap<string, number>
	unknown: number
	undeclared: number
	added_within_week: ReadonlyMap<number, number>
	by_escape: ReadonlyMap<EscapeClass, number>
	soon_after_merge: SoonAfterMerge
}

// The traced defects whose cause pull request was read with a merge time (`dated`), and of those the
// ones filed within a week of that merge (`within`).
interface SoonAfterMerge {
	within: number
	dated: number
}

// One area's defect rate over a period: the merged pull requests that touched it, the period's
// defects whose origin pull request touched it, and the one over the other.
interface AreaRate {
	area: string
	merges: number
	defects: number
	rate: number
}

// The run's own records, which nearly every merge adds, say nothing about what the pull request
// changed.
function changed(files: ReadonlyArray<PrFile>): ReadonlyArray<PrFile> {
	return files.filter((file) => !run_record_path.is_run_record(file.filename))
}

// A pull request that brought in a new non-test file added a mechanism; one that took out more than it
// put in removed; anything else changed what was there.
function change_kind(files: ReadonlyArray<PrFile>): ChangeKind {
	const source = changed(files).filter((file) => !TEST_FILE.test(file.filename))

	if (source.some((file) => file.status === 'added')) return 'add'

	const added = source.reduce((sum, file) => sum + file.additions, 0)
	const removed = source.reduce((sum, file) => sum + file.deletions, 0)

	return removed > added ? 'remove' : 'fix'
}

// `scripts/<dir>` for a script, the top-level directory otherwise, and one bucket for root files.
function area_of(filename: string): string {
	const segments = filename.split('/')

	if (segments.length === 1) return ROOT_AREA

	const is_script = segments[0] === SCRIPTS_ROOT && segments.length > SCRIPT_AREA_DEPTH
	const depth = is_script ? SCRIPT_AREA_DEPTH : 1

	return segments.slice(0, depth).join('/')
}

// The areas a change's file names touch, once each, leaving out the run's own records.
function path_areas(filenames: ReadonlyArray<string>): ReadonlyArray<string> {
	const kept = filenames.filter((filename) => !run_record_path.is_run_record(filename))

	return [...new Set(kept.map((filename) => area_of(filename)))]
}

function areas(files: ReadonlyArray<PrFile>): ReadonlyArray<string> {
	return path_areas(files.map((file) => file.filename))
}

function increment<K>(counts: Map<K, number>, key: K): void {
	counts.set(key, (counts.get(key) ?? 0) + 1)
}

function count_by<K>(
	items: ReadonlyArray<Attributed>,
	keys: (item: Attributed) => ReadonlyArray<K>,
): Map<K, number> {
	const counts = new Map<K, number>()

	for (const item of items) for (const key of keys(item)) increment(counts, key)

	return counts
}

function within_week(issue: ReportIssue, origin: OriginPr): boolean {
	const elapsed = Date.parse(issue.created_at) - Date.parse(origin.merged_at)

	return elapsed >= 0 && elapsed <= WEEK_MS
}

function attribute(issue: ReportIssue): Attributed | undefined {
	const origin = defect_origin_line.parse(issue.body)

	return origin?.kind === 'pr' ? { issue, pr: origin.pr } : undefined
}

function attributed(issues: ReadonlyArray<ReportIssue>): ReadonlyArray<Attributed> {
	return issues.map((issue) => attribute(issue)).filter((item) => item !== undefined)
}

// Every pull request an origin line names, once — what the report has to read.
function origin_prs(issues: ReadonlyArray<ReportIssue>): ReadonlyArray<number> {
	return [...new Set(attributed(issues).map(({ pr }) => pr))]
}

function soon_after_adding(
	items: ReadonlyArray<Attributed>,
	prs: ReadonlyMap<number, OriginPr>,
): Map<number, number> {
	return count_by(items, ({ issue, pr }) => {
		const origin = prs.get(pr)

		return origin?.kind === 'add' && within_week(issue, origin) ? [pr] : []
	})
}

function after_merge(
	items: ReadonlyArray<Attributed>,
	prs: ReadonlyMap<number, OriginPr>,
): SoonAfterMerge {
	const dated = items
		.map(({ issue, pr }) => ({ issue, origin: prs.get(pr) }))
		.filter((item) => (item.origin?.merged_at ?? '') !== '')

	return {
		within: dated.filter(({ issue, origin }) => origin !== undefined && within_week(issue, origin))
			.length,
		dated: dated.length,
	}
}

// Every counted defect's escape class, traced or not: the reason a check let it through.
function by_escape(issues: ReadonlyArray<ReportIssue>): Map<EscapeClass, number> {
	const counts = new Map<EscapeClass, number>()

	for (const issue of issues) increment(counts, defect_escape.class_of(issue.body))

	return counts
}

function count_origins(issues: ReadonlyArray<ReportIssue>, kind: 'unknown' | undefined): number {
	return issues.filter((issue) => defect_origin_line.parse(issue.body)?.kind === kind).length
}

function aggregate(
	issues: ReadonlyArray<ReportIssue>,
	prs: ReadonlyMap<number, OriginPr>,
): DefectReport {
	const items = attributed(issues)

	return {
		by_pr: count_by(items, ({ pr }) => [pr]),
		by_kind: count_by(items, ({ pr }) => [prs.get(pr)?.kind ?? UNREAD_AREA]),
		by_area: count_by(items, ({ pr }) => prs.get(pr)?.areas ?? [UNREAD_AREA]),
		unknown: count_origins(issues, 'unknown'),
		undeclared: count_origins(issues, undefined),
		added_within_week: soon_after_adding(items, prs),
		by_escape: by_escape(issues),
		soon_after_merge: after_merge(items, prs),
	}
}

// The issues filed at or after `since` — the period a `--since <days>` report counts.
function filed_since(issues: ReadonlyArray<ReportIssue>, since: Date): ReadonlyArray<ReportIssue> {
	return issues.filter((issue) => Date.parse(issue.created_at) >= since.getTime())
}

function since_days(days: number, now: Date): Date {
	return new Date(now.getTime() - days * MS_PER_DAY)
}

// Each area a period's merges touched, highest rate first: an area no merge touched has no rate.
function area_rates(
	by_area: ReadonlyMap<string, number>,
	merges: ReadonlyMap<string, number>,
): ReadonlyArray<AreaRate> {
	return [...merges]
		.map(([area, count]) => {
			const defects = by_area.get(area) ?? 0

			return { area, merges: count, defects, rate: defects / count }
		})
		.toSorted((left, right) => right.rate - left.rate || right.merges - left.merges)
}

const defect_report = {
	aggregate,
	area_of,
	area_rates,
	areas,
	change_kind,
	filed_since,
	origin_prs,
	path_areas,
	since_days,
	WEEK_DAYS,
}

export type { AreaRate, ChangeKind, DefectReport, OriginPr, PrFile, ReportIssue, SoonAfterMerge }
export { defect_report }
