import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { describe, expect, it } from 'vitest'
import { delivered_rules, type MeasuredRule } from './delivered-rules'
import { guard_remedy } from './guard-remedy'
import type { RefusalLoss } from './rule-refusal-loss'
import { rule_value, type RuleReading } from './rule-value'
import {
	rule_value_candidates,
	type LedgerEvidence,
	type VerdictEvidence,
} from './rule-value-candidates'

// `file-body` is refused on every occurrence (`decide`), unmeasured; `issue-comments` once per run,
// measurable; `rule-body` and `timed-rerun` are judgment-class rows refused once per run; `git-force`
// is a no-run guard.
const EVERY_OCCURRENCE = 'file-body'
const ONCE_PER_RUN = 'issue-comments'
const JUDGMENT = 'rule-body'
const OTHER_JUDGMENT = 'timed-rerun'
const NO_RUN = 'git-force'
const SESSION_SCOPE = 'session scope'
const { MIN_RUNS_FOR_RETIREMENT } = rule_value_candidates

function reading(id: string, overrides: Partial<RuleReading> = {}): RuleReading {
	const blank = rule_value.measure([]).find((candidate) => candidate.id === id)

	if (blank === undefined) throw new Error(`no reading for ${id}`)

	return { ...blank, ...overrides }
}

function rule_of(id: string): MeasuredRule {
	const found = delivered_rules.MEASURED_RULES.find((rule) => rule.id === id)

	if (found === undefined) throw new Error(`no rule ${id}`)

	return found
}

function loss(lost_ms: number): RefusalLoss {
	return { refusals: 1, recovered: 1, lost_ms, waited_ms: 0, lost_trips: 1 }
}

// The ledger demoting the rows named, by the names the ledger files them under.
function ledger_of(
	demoted_ids: ReadonlyArray<string>,
	extra: ReadonlyArray<string> = [],
): LedgerEvidence {
	const demoted = demoted_ids.flatMap((id) => rule_value_candidates.ledger_names(rule_of(id)))

	return { days: 7, rules: [...demoted, ...extra], demoted: new Set(demoted), applied: new Set() }
}

function evidence(
	readings: ReadonlyArray<RuleReading>,
	overrides: Partial<VerdictEvidence> = {},
): VerdictEvidence {
	return { readings, runs: MIN_RUNS_FOR_RETIREMENT, losses: new Map(), ...overrides }
}

function verdict(one: RuleReading, overrides: Partial<VerdictEvidence> = {}): string {
	return rule_value_candidates.verdict_of(one, evidence([one], overrides))
}

describe('rule_value_candidates — the rows the fixtures stand for', () => {
	it('classes each fixture row as the tests assume', () => {
		expect(rule_of(EVERY_OCCURRENCE).decide).toBeDefined()
		expect(rule_of(ONCE_PER_RUN).decide).toBeUndefined()
		expect(reading(ONCE_PER_RUN).is_measurable).toBe(true)
		expect(reading(EVERY_OCCURRENCE).is_measurable).toBe(false)
		expect([JUDGMENT, OTHER_JUDGMENT].map((id) => guard_remedy.remedy_of(id))).toStrictEqual([
			'judgment',
			'judgment',
		])
		expect(guard_remedy.is_no_run(NO_RUN)).toBe(true)
	})
})

describe('rule_value_candidates.verdict_of — retire', () => {
	it('retires an unreached measurable rule once the window reaches the threshold', () => {
		expect(verdict(reading(ONCE_PER_RUN))).toBe('retire')
	})

	// Its trigger is the violation, so `reached 0` reads "never broken", not "never arose".
	it('never retires an unmeasured rule, however many runs', () => {
		expect(verdict(reading(EVERY_OCCURRENCE))).toBe('keep')
	})

	it('judges nothing below the threshold', () => {
		expect(verdict(reading(ONCE_PER_RUN), { runs: MIN_RUNS_FOR_RETIREMENT - 1 })).toBe('keep')
	})
})

describe('rule_value_candidates.verdict_of — demote, condense, automate', () => {
	it('condenses a refused every-occurrence rule and not one never refused', () => {
		expect(verdict(reading(EVERY_OCCURRENCE, { sessions: 2, refusals: 1 }))).toBe('condense')
		expect(verdict(reading(EVERY_OCCURRENCE, { sessions: 2 }))).toBe('keep')
	})

	it('retires an unreached rule the ledger also demotes', () => {
		expect(verdict(reading(ONCE_PER_RUN), { ledger: ledger_of([ONCE_PER_RUN]) })).toBe('retire')
	})

	it('demotes a rule the ledger names, ahead of condense', () => {
		const refused = reading(EVERY_OCCURRENCE, { sessions: 2, refusals: 1 })

		expect(verdict(refused, { ledger: ledger_of([EVERY_OCCURRENCE]) })).toBe('demote')
	})

	it('automates a refused judgment-class rule that is not every-occurrence', () => {
		expect(verdict(reading(JUDGMENT, { sessions: 2, refusals: 1 }))).toBe('automate')
		expect(verdict(reading(ONCE_PER_RUN, { sessions: 2, refusals: 1 }))).toBe('keep')
	})

	it('keeps a refused rule whose demotion is already applied, not condensing it', () => {
		const refused = reading(EVERY_OCCURRENCE, { sessions: 2, refusals: 1 })
		const applied = new Set(rule_value_candidates.ledger_names(rule_of(EVERY_OCCURRENCE)))

		expect(verdict(refused, { ledger: { ...ledger_of([]), applied } })).toBe('keep')
	})

	it('still retires an unreached rule whose demotion is already applied', () => {
		const applied = new Set(rule_value_candidates.ledger_names(rule_of(ONCE_PER_RUN)))

		expect(verdict(reading(ONCE_PER_RUN), { ledger: { ...ledger_of([]), applied } })).toBe('retire')
	})

	it('keeps a no-run guard that would otherwise be demoted and automated', () => {
		const refused = reading(NO_RUN, { sessions: 3, refusals: 3 })

		expect(verdict(refused, { ledger: ledger_of([NO_RUN]) })).toBe('keep')
	})
})

describe('rule_value_candidates.judge — one row per rule, ranked', () => {
	it('orders by verdict and ranks automate rows by refusals, then lost time', () => {
		const readings = [
			reading(NO_RUN, { sessions: 1, refusals: 9 }),
			reading(OTHER_JUDGMENT, { sessions: 2, refusals: 2 }),
			reading(JUDGMENT, { sessions: 2, refusals: 2 }),
			reading(EVERY_OCCURRENCE, { sessions: 1, refusals: 1 }),
			reading(ONCE_PER_RUN),
		]
		const losses = new Map([
			[JUDGMENT, loss(5000)],
			[OTHER_JUDGMENT, loss(1000)],
		])

		expect(rule_value_candidates.judge(evidence(readings, { losses }))).toStrictEqual([
			{ id: ONCE_PER_RUN, verdict: 'retire', is_measured: true },
			{ id: EVERY_OCCURRENCE, verdict: 'condense', is_measured: false },
			{ id: JUDGMENT, verdict: 'automate', is_measured: true },
			{ id: OTHER_JUDGMENT, verdict: 'automate', is_measured: true },
			{ id: NO_RUN, verdict: 'keep', is_measured: false },
		])
	})

	it('ranks the automate row with more refusals first, whatever time it lost', () => {
		const readings = [
			reading(JUDGMENT, { sessions: 2, refusals: 2 }),
			reading(OTHER_JUDGMENT, { sessions: 3, refusals: 3 }),
		]
		const losses = new Map([[JUDGMENT, loss(5000)]])
		const rows = rule_value_candidates.judge(evidence(readings, { losses }))

		expect(rows.map((row) => row.id)).toStrictEqual([OTHER_JUDGMENT, JUDGMENT])
	})
})

// The ledger files a refusal under its row id, older lines under its `⛔ <rule>:` opening (`hook-ledger.ts`).
describe('rule_value_candidates.ledger_names — the ledger name a row is matched by', () => {
	it('is the row id first, then the name older lines carry for the row’s own refusal', () => {
		const names = rule_value_candidates.ledger_names(rule_of(NO_RUN))

		expect(names[0]).toBe(NO_RUN)
		expect(names).toContain(hook_ledger.rule_of(rule_of(NO_RUN).reason))
	})

	it('matches a ledger line named by a row id', () => {
		const ledger = ledger_of([], [NO_RUN])

		expect(rule_value_candidates.unmatched_rules(evidence([], { ledger }))).toStrictEqual([])
	})

	it('lists a ledger name no row files under, and not one a row does', () => {
		const ledger = ledger_of([NO_RUN], [SESSION_SCOPE])

		expect(rule_value_candidates.unmatched_rules(evidence([], { ledger }))).toStrictEqual([
			SESSION_SCOPE,
		])
	})
})

// A condense row and an automate row, rendered over the ledger given.
function rendered(ledger?: VerdictEvidence['ledger']): Array<string> {
	const readings = [
		reading(EVERY_OCCURRENCE, { sessions: 1, refusals: 1 }),
		reading(JUDGMENT, { sessions: 1, refusals: 1 }),
	]
	const read = evidence(readings, { ledger })

	return rule_value_candidates.render(rule_value_candidates.judge(read), read).split('\n')
}

const UNREAD_ROWS = [
	`  ${EVERY_OCCURRENCE}  condense (demote unmeasured)         unmeasured`,
	`  ${JUDGMENT}  automate rank 1 (demote unmeasured)`,
]

describe('rule_value_candidates.render — the verdict table', () => {
	it('says demote was not read, and marks the rows it outranks, without a ledger', () => {
		expect(rendered()).toStrictEqual([
			`verdicts (${String(MIN_RUNS_FOR_RETIREMENT)} runs, retire threshold ${String(MIN_RUNS_FOR_RETIREMENT)}; demote unmeasured — --period <days> reads the hook ledger):`,
			...UNREAD_ROWS,
		])
	})

	it('names the ledger window and lists its unmatched names with a ledger', () => {
		const lines = rendered(ledger_of([], [SESSION_SCOPE]))

		expect(lines[0]).toContain("demote over the hook ledger's last 7 day(s)")
		expect(lines.slice(1)).toStrictEqual([
			`  ${EVERY_OCCURRENCE}  condense         unmeasured`,
			`  ${JUDGMENT}  automate rank 1`,
			`ledger rules matching no measured rule: ${SESSION_SCOPE}`,
		])
	})
})

describe('rule_value_candidates.render — the ledger lines', () => {
	it('reads none where every ledger name matches a measured rule', () => {
		expect(rendered(ledger_of([NO_RUN])).at(-1)).toBe(
			'ledger rules matching no measured rule: none',
		)
	})

	it('says no ledger could be read where the period found none', () => {
		const lines = rendered(rule_value_candidates.LEDGER_UNREADABLE)

		expect(lines[0]).toContain('demote unmeasured — no hook ledger to read')
		expect(lines[0]).not.toContain('--period')
		expect(lines.slice(1)).toStrictEqual(UNREAD_ROWS)
	})
})
