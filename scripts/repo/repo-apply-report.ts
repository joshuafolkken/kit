import { repo_diff_logic, type DiffEntry, type DiffKind } from './repo-diff-logic'
import { repo_setting } from './repo-setting'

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

function entry_line(entry: DiffEntry): string {
	const suffix = SUFFIXES[entry.kind] ?? ''

	return `    ${KIND_MARKS[entry.kind]} ${entry.key}: ${entry.detail}${suffix}`
}

function count_text(entries: ReadonlyArray<DiffEntry>): string {
	return KIND_ORDER.map((kind) => ({
		kind,
		count: entries.filter((entry) => entry.kind === kind).length,
	}))
		.filter(({ count }) => count > 0)
		.map(({ kind, count }) => `${String(count)} ${KIND_LABELS[kind]}`)
		.join(' · ')
}

// An unreadable answer names its possible causes and no remediation, as every repository-setting
// report does.
function unreadable_hint(entries: ReadonlyArray<DiffEntry>): Array<string> {
	if (entries.every((entry) => entry.kind !== 'unreadable')) return []

	return [
		'    Unreadable is not off: `gh` is missing or unauthenticated, a request failed, or the endpoint needs admin access.',
	]
}

function format_report(entries: ReadonlyArray<DiffEntry>, repo: string | undefined): Array<string> {
	const mark = repo_diff_logic.has_failure(entries) ? '⚠' : '✔'
	const summary = `  ${mark} ${LABEL} (${repo_setting.report_target(repo)}): ${count_text(entries)}`
	const shown = entries.filter((entry) => entry.kind !== 'in-sync')

	return [summary, ...shown.map((entry) => entry_line(entry)), ...unreadable_hint(entries)]
}

const repo_apply_report = { format_report }

export { repo_apply_report }
