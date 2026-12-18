import { describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { guard_remedy } from './guard-remedy'
import { stop_rule_rows } from './stop-rule-rows'

// The guards composed outside the enumeration, which the table classes all the same.
const COMPOSED_GUARDS = ['duplicate-read', 'run-watcher', 'parent-cut', 'issue-watch']
// The one rewrite `pretool-guard.ts` makes itself rather than through a row.
const FOREGROUND_REWRITE = 'lane-background'
// A generated row of the `oracle-consulted` family.
const ORACLE_ROW = 'oracle-consulted:pkg:scout'

const GUARD_IDS = [...delivered_rules.MEASURED_RULES.map((rule) => rule.id), ...COMPOSED_GUARDS]
const STOP_IDS = stop_rule_rows.ROWS.map((rule) => rule.id)
const FAMILIES = new Set([...GUARD_IDS, ...STOP_IDS].map((id) => id.split(':', 1)[0]))
const REWRITE_IDS = new Set(
	delivered_rules.DELIVERED_RULES.filter((rule) => rule.rewrite !== undefined).map(
		(rule) => rule.id,
	),
)

describe('guard_remedy — every PreToolUse guard is classed', () => {
	it.each(GUARD_IDS)('%s has a remedy', (id) => {
		expect(guard_remedy.remedy_of(id)).toBeDefined()
	})

	it.each(Object.keys(guard_remedy.GUARD_REMEDIES))('%s names a guard', (id) => {
		expect(FAMILIES.has(id)).toBe(true)
	})

	it.each(STOP_IDS)('the Stop guard %s is classed judgment', (id) => {
		expect(guard_remedy.remedy_of(id)).toBe('judgment')
	})

	it('classes a row family by the prefix before the colon', () => {
		expect(guard_remedy.remedy_of(ORACLE_ROW)).toBe('judgment')
	})
})

describe('guard_remedy — the rewrite class matches the rows that rewrite', () => {
	it.each([...REWRITE_IDS])('%s, which carries a rewrite, is classed rewrite', (id) => {
		expect(guard_remedy.is_rewrite(id)).toBe(true)
	})

	const classed = Object.keys(guard_remedy.GUARD_REMEDIES).filter(
		(id) => guard_remedy.is_rewrite(id) && id !== FOREGROUND_REWRITE,
	)

	it.each(classed)('%s, classed rewrite, carries a rewrite', (id) => {
		expect(REWRITE_IDS.has(id)).toBe(true)
	})
})

// joshuafolkken/kit#3931: a guard is the third rung of `principles.md` → "automate-first", so a new
// `PreToolUse` or `Stop` guard added without saying why it cannot run itself fails here.
describe('guard_remedy — every guard says why it is not automated', () => {
	it.each([...GUARD_IDS, ...STOP_IDS])('%s carries a non-empty why', (id) => {
		expect(guard_remedy.why_of(id)?.trim()).toBeTruthy()
	})

	it('reads a family row through its prefix', () => {
		expect(guard_remedy.why_of(ORACLE_ROW)).toBe(guard_remedy.why_of('oracle-consulted'))
	})
})

const NO_RUN_GUARDS = [
	'destructive-command',
	'egress',
	'git-force',
	'index-mutation',
	'protected-file',
	'repo-admin',
	'third-party-write',
	'unasked-filing',
	'unordered-stop',
	'worktree-mutation',
]

// `rule:value` keeps a no-run guard whatever its reading says (`rule-value-candidates.ts`).
describe('guard_remedy.is_no_run — the guards whose call must not run at all', () => {
	it.each(NO_RUN_GUARDS)('%s is no-run', (id) => {
		expect(guard_remedy.is_no_run(id)).toBe(true)
	})

	it.each(['batching', 'file-body', 'piped-verification', 'stop-notify', 'no-such-guard'])(
		'%s is not',
		(id) => {
			expect(guard_remedy.is_no_run(id)).toBe(false)
		},
	)

	it('classes exactly the guards whose call must not run at all', () => {
		const no_run = Object.keys(guard_remedy.GUARD_REMEDIES).filter((id) =>
			guard_remedy.is_no_run(id),
		)

		expect(no_run.toSorted((left, right) => left.localeCompare(right))).toStrictEqual(NO_RUN_GUARDS)
	})

	it('resolves a family row as remedy_of does', () => {
		expect(guard_remedy.is_no_run('git-force:branch-delete')).toBe(true)
	})

	it('classes every no-run row judgment', () => {
		const no_run = Object.keys(guard_remedy.GUARD_REMEDIES).filter((id) =>
			guard_remedy.is_no_run(id),
		)

		expect(no_run.map((id) => guard_remedy.remedy_of(id))).toStrictEqual(
			no_run.map(() => 'judgment'),
		)
	})
})
