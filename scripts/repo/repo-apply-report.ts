import { repo_diff_logic, type ApplyMode, type DiffEntry, type DiffKind } from './repo-diff-logic'
import { repo_setting } from './repo-setting'
import type { WriteResult, WriteStatus } from './repo-write-logic'

// The lines `josh repo:apply`, `josh doctor`, `init` and `sync` print for one diff: a summary, then
// one line per entry that is not in sync. Pure.

const LABEL = 'Repository settings'
const KIND_ORDER: ReadonlyArray<DiffKind> = [
	'in-sync',
	'add',
	'turn-on',
	'turn-off',
	'change',
	'extra',
	'skipped',
	'plan',
	'unreadable',
]
const KIND_MARKS: Readonly<Record<DiffKind, string>> = {
	'in-sync': '✔',
	add: '+',
	'turn-on': '+',
	'turn-off': '-',
	change: '~',
	extra: '·',
	skipped: '·',
	plan: '?',
	unreadable: '⚠',
}
const KIND_LABELS: Readonly<Record<DiffKind, string>> = {
	'in-sync': 'in sync',
	add: 'to add',
	'turn-on': 'to turn on',
	'turn-off': 'to turn off (--enforce)',
	change: 'to change (--enforce)',
	extra: 'extra (kept)',
	skipped: 'skipped',
	plan: 'plan-dependent',
	unreadable: 'unreadable',
}
const ENFORCE_ONLY_NOTE = ' [--enforce only]'
const SUFFIXES: Readonly<Partial<Record<DiffKind, string>>> = {
	'turn-off': ENFORCE_ONLY_NOTE,
	change: ENFORCE_ONLY_NOTE,
}

// The `[--enforce only]` note is the additive diff's: an enforce-mode diff writes those entries too.
// A `plan` entry carries the note of the write it stands in for, which the additive mode leaves out.
function entry_line(entry: DiffEntry, mode: ApplyMode): string {
	const suffix = mode === 'additive' ? (SUFFIXES[entry.pending ?? entry.kind] ?? '') : ''

	return `    ${KIND_MARKS[entry.kind]} ${entry.key}: ${entry.detail}${suffix}`
}

// `3 in sync · 1 to add`: one count per kind present, in `order`.
function counted<Kind extends string>(
	kinds: ReadonlyArray<Kind>,
	order: ReadonlyArray<Kind>,
	labels: Readonly<Record<Kind, string>>,
): string {
	return order
		.map((kind) => ({ kind, count: kinds.filter((candidate) => candidate === kind).length }))
		.filter(({ count }) => count > 0)
		.map(({ kind, count }) => `${String(count)} ${labels[kind]}`)
		.join(' · ')
}

function count_text(entries: ReadonlyArray<DiffEntry>): string {
	return counted(
		entries.map((entry) => entry.kind),
		KIND_ORDER,
		KIND_LABELS,
	)
}

// An unreadable answer names its possible causes and no remediation, as every repository-setting
// report does.
function unreadable_hint(entries: ReadonlyArray<DiffEntry>): Array<string> {
	if (entries.every((entry) => entry.kind !== 'unreadable')) return []

	return [
		'    Unreadable is not off: `gh` is missing or unauthenticated, a request failed, or the endpoint needs admin access.',
	]
}

function format_report(
	entries: ReadonlyArray<DiffEntry>,
	repo: string | undefined,
	mode: ApplyMode = 'additive',
): Array<string> {
	const mark = repo_diff_logic.has_failure(entries) ? '⚠' : '✔'
	const summary = `  ${mark} ${LABEL} (${repo_setting.report_target(repo)}): ${count_text(entries)}`
	const shown = entries.filter((entry) => entry.kind !== 'in-sync')

	return [summary, ...shown.map((entry) => entry_line(entry, mode)), ...unreadable_hint(entries)]
}

const RESULT_MARKS: Readonly<Record<WriteStatus, string>> = {
	applied: '✔',
	accepted: '✔',
	plan: '?',
	skipped: '·',
	failed: '✗',
}
const RESULT_LABELS: Readonly<Record<WriteStatus, string>> = {
	applied: 'applied',
	accepted: 'accepted (GitHub applies it asynchronously)',
	plan: 'skipped (plan)',
	skipped: 'skipped',
	failed: 'failed',
}
const RESULT_ORDER: ReadonlyArray<WriteStatus> = [
	'applied',
	'accepted',
	'plan',
	'skipped',
	'failed',
]
const MODE_FLAGS: Readonly<Record<ApplyMode, string>> = {
	additive: '--apply',
	enforce: '--enforce --apply',
}

function result_line(result: WriteResult): string {
	const detail = result.detail === '' ? '' : ` — ${result.detail}`

	return `    ${RESULT_MARKS[result.status]} ${RESULT_LABELS[result.status]}: ${result.label} (${result.keys.join(', ')})${detail}`
}

function result_summary(results: ReadonlyArray<WriteResult>): string {
	if (results.length === 0) return '  ✔ No changes: nothing to write.'
	const mark = results.some((result) => result.status === 'failed') ? '⚠' : '✔'
	const statuses = results.map((result) => result.status)

	return `  ${mark} Writes: ${counted(statuses, RESULT_ORDER, RESULT_LABELS)}`
}

// One line per request sent (a refused request split by its fallback counts twice), then a summary.
function format_write_report(results: ReadonlyArray<WriteResult>, mode: ApplyMode): Array<string> {
	return [
		`  Repository settings writes (${MODE_FLAGS[mode]}):`,
		...results.map((result) => result_line(result)),
		result_summary(results),
	]
}

const repo_apply_report = { format_report, format_write_report }

export { repo_apply_report }
