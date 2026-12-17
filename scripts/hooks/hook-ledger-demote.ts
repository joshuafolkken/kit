import { delivered_rules } from '#scripts/rules/delivered-rules'
import { guard_remedy } from '#scripts/rules/guard-remedy'
import { rule_value_candidates } from '#scripts/rules/rule-value-candidates'
import { hook_demoted } from './hook-demoted'
import { hook_ledger_passed } from './hook-ledger-passed'
import { hook_ledger_read, type LedgerGroup, type LedgerLine } from './hook-ledger-read'

// `josh hook:ledger --demote` (joshuafolkken/kit#6591): the rules the ledger shows mostly refusing work
// the same session then ran — at least `MIN_REFUSALS` refusals over the period, `MIN_PASSED_SHARE` or
// more of them run unchanged afterwards (#6587's rule, `hook-ledger-passed.ts`). `--apply` records them in `.josh/hook-demoted.json`, where
// the PreToolUse guard turns their refusals into notices (`hook-demoted.ts`); `--restore <rule>` takes
// one back out.

const MIN_REFUSALS = 10
const MIN_PASSED_SHARE = 0.5
const PREFIX = 'josh hook:ledger:'
// A dry run lists; demoting a guard drops what it protects, so applying is the owner's call.
const APPLY_OWNER = `${PREFIX} candidates only — the repository owner decides --apply, rule by rule`

function is_mostly_passed(group: LedgerGroup, passed: ReadonlySet<LedgerLine>): boolean {
	const passed_count = group.lines.filter((line) => passed.has(line)).length

	return group.lines.length >= MIN_REFUSALS && passed_count >= group.lines.length * MIN_PASSED_SHARE
}

// The ledger names of the no-run guards (`guard_remedy.is_no_run`): their call must not run at all, so
// no ledger reading makes one a candidate — `rule:value` keeps them too, and `--apply` writes every
// candidate.
function no_run_names(): Set<string> {
	const rules = delivered_rules.MEASURED_RULES.filter((rule) => guard_remedy.is_no_run(rule.id))

	return new Set(rules.flatMap((rule) => rule_value_candidates.ledger_names(rule)))
}

function candidates(
	groups: ReadonlyArray<LedgerGroup>,
	passed: ReadonlySet<LedgerLine>,
): Array<string> {
	const no_run = no_run_names()
	const rules = groups
		.filter((group) => !no_run.has(group.rule) && is_mostly_passed(group, passed))
		.map((group) => group.rule)

	return [...new Set(rules)]
}

// The candidates of the period's lines — the one reading `hook:ledger --demote` and `rule:value
// --period` share.
async function candidates_of(lines: ReadonlyArray<LedgerLine>): Promise<Array<string>> {
	const passed = await hook_ledger_passed.read_passed(lines)

	return candidates(hook_ledger_read.group(lines), passed)
}

// The candidates, one line each, and — with `--apply` — the file they were added to.
async function report(
	rules: ReadonlyArray<string>,
	should_apply: boolean,
	file: string,
): Promise<string> {
	if (rules.length === 0) return `${PREFIX} no rule meets the demotion rule`

	const listed = rules.map((rule) => `${PREFIX} demote ${rule}`)

	if (!should_apply) return [...listed, APPLY_OWNER].join('\n')

	await hook_demoted.write_rules(new Set([...hook_demoted.read_rules(file), ...rules]), file)

	return [...listed, `${PREFIX} recorded in ${file}`].join('\n')
}

async function restore(rule: string, file: string): Promise<string> {
	const demoted = hook_demoted.read_rules(file)

	if (!demoted.has(rule)) return `${PREFIX} ${rule} is not demoted`

	await hook_demoted.write_rules(new Set([...demoted].filter((kept) => kept !== rule)), file)

	return `${PREFIX} restored ${rule} to blocking`
}

const hook_ledger_demote = { candidates_of, report, restore }

export { hook_ledger_demote }
