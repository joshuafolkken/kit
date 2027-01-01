import { describe, expect, it } from 'vitest'
import { repo_definition, type RulesetDefinition, type SettingDefinition } from './repo-definition'
import {
	repo_diff_logic,
	type DiffEntry,
	type DiffKind,
	type ExistingRuleset,
	type RepoSnapshot,
} from './repo-diff-logic'

const PUBLIC = 'public'
const PRIVATE = 'private'
const MAIN = 'main'
const CHECKS = 'Checks'
const LINT = 'Lint'
const MAIN_ID = 11
const MAIN_RULESET = 'main: ruleset'
const NO_PREREQUISITES: ReadonlySet<never> = new Set()
const MERGE_COMMIT_FIELD = 'allow_merge_commit'
const AUTO_MERGE_WORKFLOW = 'auto-merge-workflow'
const MERGE_COMMIT: SettingDefinition = {
	key: MERGE_COMMIT_FIELD,
	area: 'repository',
	endpoint: '',
	field: MERGE_COMMIT_FIELD,
	desired: true,
	needs: 'any',
}
const PLAN_ITEM: SettingDefinition = {
	...MERGE_COMMIT,
	key: 'code_scanning',
	needs: 'public-or-paid',
}
const AUTO_MERGE: SettingDefinition = {
	...MERGE_COMMIT,
	key: 'allow_auto_merge',
	requires: AUTO_MERGE_WORKFLOW,
}

function snapshot(overrides: Partial<RepoSnapshot> = {}): RepoSnapshot {
	return {
		visibility: PUBLIC,
		default_branch: MAIN,
		values: new Map(),
		rulesets: [],
		...overrides,
	}
}

function with_value(key: string, value: unknown, visibility = PUBLIC): RepoSnapshot {
	return snapshot({ visibility, values: new Map([[key, value]]) })
}

function main_definition(checks: ReadonlyArray<string>): RulesetDefinition {
	const [main] = repo_definition.ruleset_definitions(checks)
	if (main === undefined) throw new Error('the main ruleset is defined first')

	return main
}

// An existing ruleset that matches the definition body exactly, with the checks named.
function production_definition(): RulesetDefinition {
	const production = repo_definition
		.ruleset_definitions([])
		.find((definition) => definition.body.name === 'production')
	if (production === undefined) throw new Error('the production ruleset is defined')

	return production
}

function existing_main(checks: ReadonlyArray<string>, name = MAIN): ExistingRuleset {
	const { body } = main_definition(checks)

	return {
		id: MAIN_ID,
		name,
		target: body.target,
		enforcement: body.enforcement,
		conditions: { ref_name: { include: [...body.conditions.ref_name.include] } },
		bypass_actors: [],
		rules: body.rules.map((rule) => ({ type: rule.type, parameters: rule.parameters })),
	}
}

function kinds_by_key(
	entries: ReadonlyArray<{ key: string; kind: string }>,
): Record<string, string> {
	return Object.fromEntries(entries.map((entry) => [entry.key, entry.kind]))
}

describe('repo_diff_logic.compare_values', () => {
	it('reads equal values as in sync, arrays included', () => {
		expect(repo_diff_logic.compare_values(true, true)).toBe('in-sync')
		expect(repo_diff_logic.compare_values(['merge'], ['merge'])).toBe('in-sync')
	})

	it('reads a boolean flip as turn-on or turn-off', () => {
		expect(repo_diff_logic.compare_values(true, false)).toBe('turn-on')
		expect(repo_diff_logic.compare_values(false, true)).toBe('turn-off')
	})

	it('reads any other difference as a change', () => {
		expect(repo_diff_logic.compare_values('read', 'write')).toBe('change')
	})

	// An answer that could not be read is never taken to mean off.
	it('reads a missing or non-scalar answer as unreadable, never as off', () => {
		expect(repo_diff_logic.compare_values(true, undefined)).toBe('unreadable')
		expect(repo_diff_logic.compare_values(true, { enabled: false })).toBe('unreadable')
	})
})

describe('repo_diff_logic.skip_reason', () => {
	// What GitHub allows is never decided up front: the write tries it.
	it('skips no plan-dependent item for what GitHub might refuse', () => {
		expect(repo_diff_logic.skip_reason(PLAN_ITEM, NO_PREREQUISITES)).toBeUndefined()
	})

	it('skips an item whose local artifact is absent, and keeps it once present', () => {
		expect(repo_diff_logic.skip_reason(AUTO_MERGE, NO_PREREQUISITES)).toContain(
			'auto-merge workflow',
		)
		expect(repo_diff_logic.skip_reason(AUTO_MERGE, new Set([AUTO_MERGE_WORKFLOW]))).toBeUndefined()
	})
})

describe('repo_diff_logic.diff_setting', () => {
	it('describes the change from the actual to the desired value', () => {
		const entry = repo_diff_logic.diff_setting(
			MERGE_COMMIT,
			with_value(MERGE_COMMIT.key, false),
			NO_PREREQUISITES,
		)

		expect(entry).toMatchObject({ kind: 'turn-on', detail: 'false → true' })
	})

	// Only the write can tell whether a private repository's plan allows the item.
	it('reads a private repository plan-dependent item that is off as plan, not drift', () => {
		const entry = repo_diff_logic.diff_setting(
			PLAN_ITEM,
			with_value(PLAN_ITEM.key, false, PRIVATE),
			NO_PREREQUISITES,
		)

		expect(entry.kind).toBe('plan')
		expect(entry.pending).toBe('turn-on')
		expect(repo_diff_logic.is_failing(entry.kind)).toBe(false)
	})

	it('keeps a plan-dependent item that is already in place in sync', () => {
		const entry = repo_diff_logic.diff_setting(
			PLAN_ITEM,
			with_value(PLAN_ITEM.key, true, PRIVATE),
			NO_PREREQUISITES,
		)

		expect(entry.kind).toBe('in-sync')
	})

	it('reports an unread value as unreadable, which fails the report', () => {
		const entry = repo_diff_logic.diff_setting(MERGE_COMMIT, snapshot(), NO_PREREQUISITES)

		expect(entry.kind).toBe('unreadable')
		expect(repo_diff_logic.has_failure([entry])).toBe(true)
	})
})

describe('repo_diff_logic.diff_setting — a plan item it cannot read', () => {
	// A Free private repository answers 403 or leaves the field out: the write still tries it.
	it('reads a private repository refused plan item as plan, written as an addition', () => {
		const refused = new Set([PLAN_ITEM.key])
		const entry = repo_diff_logic.diff_setting(
			PLAN_ITEM,
			snapshot({ visibility: PRIVATE, refused }),
			NO_PREREQUISITES,
		)

		expect(entry).toMatchObject({ kind: 'plan', pending: 'add' })
		expect(repo_diff_logic.writes_in(entry, 'additive')).toBe(true)
	})

	// A 5xx or no answer says nothing about the plan: the item may hold any value, so it is not written.
	it('keeps a private repository plan item whose read failed otherwise unreadable', () => {
		const entry = repo_diff_logic.diff_setting(
			PLAN_ITEM,
			snapshot({ visibility: PRIVATE }),
			NO_PREREQUISITES,
		)

		expect(entry.kind).toBe('unreadable')
		expect(repo_diff_logic.writes_in(entry, 'enforce')).toBe(false)
		expect(repo_diff_logic.has_failure([entry])).toBe(true)
	})
})

describe('repo_diff_logic.match_ruleset', () => {
	it('matches by name', () => {
		const existing = existing_main([CHECKS])

		expect(repo_diff_logic.match_ruleset(main_definition([CHECKS]), [existing], MAIN)).toBe(
			existing,
		)
	})

	// The ruleset already requiring the default branch's checks is appended to, whatever it is called.
	it('falls back to the ruleset already holding the default branch checks', () => {
		const host = existing_main([CHECKS], 'Protect main')

		expect(repo_diff_logic.match_ruleset(main_definition([CHECKS]), [host], MAIN)).toBe(host)
	})

	it('matches nothing when no ruleset carries the name or the checks', () => {
		const other = { ...existing_main([]), name: 'other', rules: [] }

		expect(repo_diff_logic.match_ruleset(main_definition([CHECKS]), [other], MAIN)).toBeUndefined()
	})
})

describe('repo_diff_logic.diff_rulesets', () => {
	it('reads a matching ruleset as entirely in sync', () => {
		const entries = repo_diff_logic.diff_rulesets(
			[main_definition([CHECKS])],
			snapshot({ rulesets: [existing_main([CHECKS])] }),
			NO_PREREQUISITES,
		)

		expect(entries.every((entry) => entry.kind === 'in-sync')).toBe(true)
	})

	it('adds a missing ruleset', () => {
		const entries = repo_diff_logic.diff_rulesets(
			[main_definition([CHECKS])],
			snapshot(),
			NO_PREREQUISITES,
		)

		expect(entries).toStrictEqual([expect.objectContaining({ key: MAIN_RULESET, kind: 'add' })])
	})

	// Missing checks are appended; a check the repository requires beyond kit's is kept.
	it('adds a missing check and keeps an extra one', () => {
		const entries = repo_diff_logic.diff_rulesets(
			[main_definition([CHECKS, LINT])],
			snapshot({ rulesets: [existing_main([CHECKS, 'Deploy'])] }),
			NO_PREREQUISITES,
		)

		expect(kinds_by_key(entries)).toMatchObject({
			'main: check Checks': 'in-sync',
			'main: check Lint': 'add',
			'main: check Deploy': 'extra',
		})
	})
})

const SONAR_JOB = 'SonarQube'
const SONAR_APP = 'SonarCloud Code Analysis'
const KEPT_NOTE = 'required here, not by kit (kept)'

function diff_with_extra(wanted: string, extra: string): Array<DiffEntry> {
	return repo_diff_logic.diff_rulesets(
		[main_definition([wanted])],
		snapshot({ rulesets: [existing_main([wanted, extra])] }),
		NO_PREREQUISITES,
	)
}

function extra_of(entries: ReadonlyArray<DiffEntry>): DiffEntry | undefined {
	return entries.find((entry) => entry.kind === 'extra')
}

describe('repo_diff_logic.diff_rulesets — the SonarCloud app check', () => {
	// A skipped scan leaves the app's check unreported, so requiring it blocks the merge for good.
	it('warns that the app check can block a merge, and still only reports it', () => {
		const entries = diff_with_extra(SONAR_JOB, SONAR_APP)
		const detail = extra_of(entries)?.detail

		expect(extra_of(entries)?.key).toBe(`main: check ${SONAR_APP}`)
		expect(detail).toContain('blocks its merge')
		expect(detail).toContain("remove it from the ruleset's required checks")
		expect(detail).toContain('SonarQube already waits for the Quality Gate')
		expect(repo_diff_logic.has_failure(entries)).toBe(false)
	})

	it('does not warn without the distributed SonarQube workflow', () => {
		expect(extra_of(diff_with_extra(CHECKS, SONAR_APP))?.detail).toBe(KEPT_NOTE)
	})

	it('does not warn about another extra check', () => {
		expect(extra_of(diff_with_extra(SONAR_JOB, 'Deploy'))?.detail).toBe(KEPT_NOTE)
	})
})

describe('repo_diff_logic.diff_rulesets — bypass actors', () => {
	// `--enforce` clears them, which also ends an admin's direct push — so the line says so.
	it('reports bypass actors as an enforce-only turn-off that warns about direct pushes', () => {
		const existing = { ...existing_main([CHECKS]), bypass_actors: [{ actor_id: 5 }] }
		const entries = repo_diff_logic.diff_rulesets(
			[main_definition([CHECKS])],
			snapshot({ rulesets: [existing] }),
			NO_PREREQUISITES,
		)
		const bypass = entries.find((entry) => entry.key === 'main: bypass actors')

		expect(bypass).toMatchObject({ kind: 'turn-off', ruleset_id: MAIN_ID })
		expect(bypass?.detail).toContain('admins can no longer push')
	})
})

describe('repo_diff_logic.diff_rulesets — what is not compared', () => {
	it('reports a ruleset outside the definition as extra, never as drift', () => {
		const other = { ...existing_main([]), id: MAIN_ID + 1, name: 'other', rules: [] }
		const entries = repo_diff_logic.diff_rulesets(
			[],
			snapshot({ rulesets: [other] }),
			NO_PREREQUISITES,
		)

		expect(entries).toStrictEqual([
			expect.objectContaining({ key: 'other: ruleset', kind: 'extra' }),
		])
		expect(repo_diff_logic.has_failure(entries)).toBe(false)
	})

	it('skips a ruleset whose local artifact is absent', () => {
		const entries = repo_diff_logic.diff_rulesets(
			[production_definition()],
			snapshot(),
			NO_PREREQUISITES,
		)

		expect(entries).toStrictEqual([
			expect.objectContaining({ key: 'production: ruleset', kind: 'skipped' }),
		])
	})
})

describe('repo_diff_logic.diff_rulesets — a skipped ruleset that exists', () => {
	// The skipped definition still names it, so it is not "outside the definition".
	it('reports it as skipped only, not extra', () => {
		const production = production_definition()
		const existing = { ...existing_main([], production.body.name), id: MAIN_ID + 2 }
		const entries = repo_diff_logic.diff_rulesets(
			[production],
			snapshot({ rulesets: [existing] }),
			NO_PREREQUISITES,
		)

		expect(entries.map((entry) => entry.kind)).toStrictEqual(['skipped'])
	})
})

describe('repo_diff_logic.diff_rulesets — answers that cannot decide', () => {
	it('reports an unread ruleset list as unreadable', () => {
		const entries = repo_diff_logic.diff_rulesets(
			[main_definition([CHECKS])],
			snapshot({ rulesets: undefined }),
			NO_PREREQUISITES,
		)

		expect(entries.map((entry) => entry.kind)).toStrictEqual(['unreadable'])
	})

	it('reads a private repository missing ruleset as plan', () => {
		const entries = repo_diff_logic.diff_rulesets(
			[main_definition([CHECKS])],
			snapshot({ visibility: PRIVATE }),
			NO_PREREQUISITES,
		)

		expect(entries.map((entry) => entry.kind)).toStrictEqual(['plan'])
	})

	// GitHub answers the Free private repository's ruleset list with 403: the create is still tried.
	it('reads a private repository refused ruleset list as plan, created by --apply', () => {
		const entries = repo_diff_logic.diff_rulesets(
			[main_definition([CHECKS])],
			snapshot({ visibility: PRIVATE, rulesets: undefined, rulesets_refused: true }),
			NO_PREREQUISITES,
		)

		expect(entries).toMatchObject([{ key: MAIN_RULESET, kind: 'plan', pending: 'add' }])
	})

	// A timeout or a 5xx on the list may hide a ruleset that exists: creating one could duplicate it.
	it('keeps a private repository ruleset list that failed otherwise unreadable', () => {
		const entries = repo_diff_logic.diff_rulesets(
			[main_definition([CHECKS])],
			snapshot({ visibility: PRIVATE, rulesets: undefined }),
			NO_PREREQUISITES,
		)

		expect(entries).toMatchObject([{ key: MAIN_RULESET, kind: 'unreadable' }])
	})
})

describe('repo_diff_logic.applies_in', () => {
	it('lets the additive mode write only additions', () => {
		expect(repo_diff_logic.applies_in('add', 'additive')).toBe(true)
		expect(repo_diff_logic.applies_in('turn-on', 'additive')).toBe(true)
		expect(repo_diff_logic.applies_in('turn-off', 'additive')).toBe(false)
		expect(repo_diff_logic.applies_in('change', 'additive')).toBe(false)
	})

	it('lets enforce write every drift but never an extra', () => {
		expect(repo_diff_logic.applies_in('turn-off', 'enforce')).toBe(true)
		expect(repo_diff_logic.applies_in('change', 'enforce')).toBe(true)
		expect(repo_diff_logic.applies_in('extra', 'enforce')).toBe(false)
	})
})

function plan_entry(pending: DiffKind): DiffEntry {
	return { area: 'repository', key: 'x', kind: 'plan', detail: 'plan', pending }
}

describe('repo_diff_logic.writes_in', () => {
	// A plan entry is tried by the write it stands in for: only the write can tell the plan's answer.
	it('carries a plan entry out by the kind it stands in for', () => {
		expect(repo_diff_logic.writes_in(plan_entry('turn-on'), 'additive')).toBe(true)
		expect(repo_diff_logic.writes_in(plan_entry('turn-off'), 'additive')).toBe(false)
		expect(repo_diff_logic.writes_in(plan_entry('turn-off'), 'enforce')).toBe(true)
		expect(repo_diff_logic.writes_in(plan_entry('unreadable'), 'enforce')).toBe(false)
	})
})
