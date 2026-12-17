import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { delivered_rules, type MeasuredRule } from './delivered-rules'
import { guard_remedy } from './guard-remedy'
import type { RefusalLoss } from './rule-refusal-loss'
import type { RuleReading } from './rule-value'

// Whether each delivered rule earns its place — one verdict per rule, the evidence
// `prompts/collaboration-workflow/residency.md` lets a retirement, a demotion or a condensation rest
// on. **It lists, never removes**: each verdict but `keep` is acted on in an Issue of its own, or kept
// with a recorded reason. The first verdict whose test the rule meets is its verdict:
//
// - **A no-run guard is always kept** (`guard_remedy.is_no_run`): its call must not run at all, so no
//   reading argues it away. A rule `.josh/hook-demoted.json` already demotes is kept too, unless it
//   retires: that demotion is acted on.
// - **Retire**: no run reached the rule, over a window large enough for "never" to mean something.
//   Below it nothing is judged, since a fresh checkout reaches no rule at all. **Measurable rows
//   only**: an unmeasured row's trigger is the violation itself, so its `reached 0` says the rule was
//   never broken — the guard working — not that its situation never arose.
// - **Demote**: the hook ledger shows the rule mostly refusing work the same session then ran
//   (`hook-ledger-demote.ts`, the reading `hook:ledger --demote` applies). Read only over a
//   `--period`, since the ledger is read by days; elsewhere it is unmeasured. It outranks condense:
//   prose is not condensed onto a hook that is about to stop blocking.
// - **Condense**: the hook refuses the rule on every occurrence (`decide`) and has refused it at least
//   once, so the prose need only point at the row — the hook, not the text, keeps it.
// - **Automate**: a judgment-class guard (`guard-remedy.ts`) that refused — each refusal a round trip
//   a command doing the step would save. Ranked by refusals, then by the time they lost.

// The one threshold: the runs a reading must cover before a rule no run reached is a retirement
// candidate.
const MIN_RUNS_FOR_RETIREMENT = 20
const SEPARATOR = ', '
const NONE = 'none'
const COLUMN_GAP = '  '
const INDENT = '  '
const UNMEASURED = 'unmeasured'
const DEMOTE_UNMEASURED = '(demote unmeasured)'
// `--period` found no hook ledger to read — outside a repository, or under a test run (`hook-ledger.ts`).
// A const assertion, so the namespace member keeps the literal type rather than widening to `string`.
const LEDGER_UNREADABLE = 'unreadable' as const

type Verdict = 'retire' | 'demote' | 'condense' | 'automate' | 'keep'

const VERDICT_ORDER: ReadonlyArray<Verdict> = ['retire', 'demote', 'condense', 'automate', 'keep']
const OUTRANKED_BY_DEMOTE: ReadonlySet<Verdict> = new Set(['condense', 'automate'])

interface RuleVerdict {
	id: string
	verdict: Verdict
	is_measured: boolean
}

// The hook ledger over `rule:value --period`'s window: every rule name it refused under, the ones its
// demotion rule names, and the ones `.josh/hook-demoted.json` already demotes — ledger names
// (`hook_ledger.rule_of`), matched to rows by `ledger_names`.
interface LedgerEvidence {
	days: number
	rules: ReadonlyArray<string>
	demoted: ReadonlySet<string>
	applied: ReadonlySet<string>
}

type LedgerReading = LedgerEvidence | typeof LEDGER_UNREADABLE

// `ledger` is absent where no period was read, and unreadable where the period found no ledger: demote
// is then unmeasured.
interface VerdictEvidence {
	readings: ReadonlyArray<RuleReading>
	runs: number
	losses: ReadonlyMap<string, RefusalLoss>
	ledger?: LedgerReading | undefined
}

type Check = (
	reading: RuleReading,
	evidence: VerdictEvidence,
	rules: ReadonlyArray<MeasuredRule>,
) => boolean

interface Ranked {
	row: RuleVerdict
	refusals: number
	lost_ms: number
}

function is_enforced_on_every_occurrence(id: string, rules: ReadonlyArray<MeasuredRule>): boolean {
	return rules.some((rule) => rule.id === id && rule.decide !== undefined)
}

function ledger_of(evidence: VerdictEvidence): LedgerEvidence | undefined {
	return evidence.ledger === LEDGER_UNREADABLE ? undefined : evidence.ledger
}

function is_retirable(reading: RuleReading, evidence: VerdictEvidence): boolean {
	return evidence.runs >= MIN_RUNS_FOR_RETIREMENT && reading.is_measurable && reading.sessions === 0
}

// The names the hook ledger files a row's refusals under: the row id a line carries since
// joshuafolkken/kit#9893, then each reason read as `hook_ledger.rule_of` reads it — the `⛔ <rule>:`
// opening older lines and the Stop blocks were named by — current and former.
function ledger_names(rule: MeasuredRule): Array<string> {
	const reasons = [rule.reason, ...(rule.former_reasons ?? []), ...(rule.stop_reasons ?? [])]

	return [rule.id, ...reasons.map((reason) => hook_ledger.rule_of(reason))]
}

function is_named(
	id: string,
	names: ReadonlySet<string> | undefined,
	rules: ReadonlyArray<MeasuredRule>,
): boolean {
	return rules.some((rule) => rule.id === id && ledger_names(rule).some((name) => names?.has(name)))
}

function is_demoted(
	reading: RuleReading,
	evidence: VerdictEvidence,
	rules: ReadonlyArray<MeasuredRule>,
): boolean {
	return is_named(reading.id, ledger_of(evidence)?.demoted, rules)
}

function is_condensable(
	reading: RuleReading,
	_evidence: VerdictEvidence,
	rules: ReadonlyArray<MeasuredRule>,
): boolean {
	return reading.refusals > 0 && is_enforced_on_every_occurrence(reading.id, rules)
}

function is_automation_candidate(reading: RuleReading): boolean {
	return reading.refusals > 0 && guard_remedy.remedy_of(reading.id) === 'judgment'
}

const CHECKS: ReadonlyArray<readonly [Verdict, Check]> = [
	['retire', is_retirable],
	['demote', is_demoted],
	['condense', is_condensable],
	['automate', is_automation_candidate],
]

// A rule whose demotion is already applied: its refusals from before the demotion must not read as
// demote, condense or automate. Retire still holds — an unreached rule is unreached either way.
function is_applied(
	id: string,
	evidence: VerdictEvidence,
	rules: ReadonlyArray<MeasuredRule>,
): boolean {
	return is_named(id, ledger_of(evidence)?.applied, rules)
}

function first_verdict(
	reading: RuleReading,
	evidence: VerdictEvidence,
	rules: ReadonlyArray<MeasuredRule>,
): Verdict {
	return CHECKS.find(([, check]) => check(reading, evidence, rules))?.[0] ?? 'keep'
}

function verdict_of(
	reading: RuleReading,
	evidence: VerdictEvidence,
	rules: ReadonlyArray<MeasuredRule> = delivered_rules.MEASURED_RULES,
): Verdict {
	if (guard_remedy.is_no_run(reading.id)) return 'keep'

	const found = first_verdict(reading, evidence, rules)

	return found === 'retire' || !is_applied(reading.id, evidence, rules) ? found : 'keep'
}

// Verdict order first; the automate rows by refusals, then by the time they lost.
function by_rank(left: Ranked, right: Ranked): number {
	const order = VERDICT_ORDER.indexOf(left.row.verdict) - VERDICT_ORDER.indexOf(right.row.verdict)

	if (order !== 0 || left.row.verdict !== 'automate') return order

	const by_refusals = right.refusals - left.refusals

	return by_refusals === 0 ? right.lost_ms - left.lost_ms : by_refusals
}

function judge(
	evidence: VerdictEvidence,
	rules: ReadonlyArray<MeasuredRule> = delivered_rules.MEASURED_RULES,
): Array<RuleVerdict> {
	const ranked = evidence.readings.map((reading) => ({
		row: {
			id: reading.id,
			verdict: verdict_of(reading, evidence, rules),
			is_measured: reading.is_measurable,
		},
		refusals: reading.refusals,
		lost_ms: evidence.losses.get(reading.id)?.lost_ms ?? 0,
	}))

	return ranked.toSorted(by_rank).map((entry) => entry.row)
}

// The ledger's rule names no measured row files its refusals under (`ledger_names`).
function unmatched_rules(
	evidence: VerdictEvidence,
	rules: ReadonlyArray<MeasuredRule> = delivered_rules.MEASURED_RULES,
): Array<string> {
	const names = new Set(rules.flatMap((rule) => ledger_names(rule)))

	return [...new Set(ledger_of(evidence)?.rules)].filter((rule) => !names.has(rule))
}

function listed(ids: ReadonlyArray<string>): string {
	return ids.length === 0 ? NONE : ids.join(SEPARATOR)
}

function verdict_text(verdict: Verdict, rank: number): string {
	return verdict === 'automate' ? `${verdict} rank ${String(rank)}` : verdict
}

// Condense and automate say so where demote, which outranks them, was not read.
function label_of(verdict: Verdict, rank: number, has_ledger: boolean): string {
	const label = verdict_text(verdict, rank)

	return has_ledger || !OUTRANKED_BY_DEMOTE.has(verdict) ? label : `${label} ${DEMOTE_UNMEASURED}`
}

function ledger_note(ledger: LedgerReading | undefined): string {
	if (ledger === undefined) return 'demote unmeasured — --period <days> reads the hook ledger'
	if (ledger === LEDGER_UNREADABLE) return 'demote unmeasured — no hook ledger to read'

	return `demote over the hook ledger's last ${String(ledger.days)} day(s)`
}

function heading(evidence: VerdictEvidence): string {
	const threshold = String(MIN_RUNS_FOR_RETIREMENT)
	const window = `${String(evidence.runs)} runs, retire threshold ${threshold}`

	return `verdicts (${window}; ${ledger_note(evidence.ledger)}):`
}

function rows_text(verdicts: ReadonlyArray<RuleVerdict>, has_ledger: boolean): Array<string> {
	const id_width = Math.max(0, ...verdicts.map((row) => row.id.length))
	// The automate rows are contiguous, sorted by rank, so a row's rank is its offset from the first.
	const first_automate = verdicts.findIndex((row) => row.verdict === 'automate')
	const labels = verdicts.map((row, index) =>
		label_of(row.verdict, index - first_automate + 1, has_ledger),
	)
	const label_width = Math.max(0, ...labels.map((label) => label.length))

	return verdicts.map((row, index) => {
		const cells = [row.id.padEnd(id_width), (labels[index] ?? '').padEnd(label_width)]

		return `${INDENT}${[...cells, row.is_measured ? '' : UNMEASURED].join(COLUMN_GAP)}`.trimEnd()
	})
}

function render(verdicts: ReadonlyArray<RuleVerdict>, evidence: VerdictEvidence): string {
	const has_ledger = ledger_of(evidence) !== undefined
	const unmatched = has_ledger
		? [`ledger rules matching no measured rule: ${listed(unmatched_rules(evidence))}`]
		: []

	return [heading(evidence), ...rows_text(verdicts, has_ledger), ...unmatched].join('\n')
}

const rule_value_candidates = {
	judge,
	ledger_names,
	render,
	unmatched_rules,
	verdict_of,
	LEDGER_UNREADABLE,
	MIN_RUNS_FOR_RETIREMENT,
}

export type { LedgerEvidence, LedgerReading, RuleVerdict, Verdict, VerdictEvidence }
export { rule_value_candidates }
