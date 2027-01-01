import { z } from 'zod'
import type {
	Needs,
	Prerequisite,
	RulesetBody,
	RulesetDefinition,
	RulesetRule,
	SettingArea,
	SettingDefinition,
} from './repo-definition'

// The comparison of one repository against `repo-definition.ts`, as a list of entries that each say
// what a write would do. Pure: the reads live in `repo-snapshot.ts`.
//
// - `add` / `turn-on`: what the default additive `--apply` writes — a missing ruleset, rule or check,
//   or a boolean that should be on.
// - `turn-off` / `change`: only `--enforce` writes them. Additive never turns a setting off nor
//   touches an enum, so a stricter value a repository chose is kept.
// - `extra`: present on the repository, absent from the definition — kept and reported, even by
//   `--enforce`.
// - `skipped`: the item cannot hold here (the artifact it serves is absent).
// - `plan`: a private repository's `public-or-paid` item that is not in place, or whose read GitHub
//   refused; whether GitHub allows it is only known when the write is tried.
// - `unreadable`: the answer could not be read, which is never taken to mean `off`.
type DiffKind =
	| 'in-sync'
	| 'add'
	| 'turn-on'
	| 'turn-off'
	| 'change'
	| 'extra'
	| 'skipped'
	| 'plan'
	| 'unreadable'

type ApplyMode = 'additive' | 'enforce'

interface DiffEntry {
	area: SettingArea | 'ruleset'
	key: string
	kind: DiffKind
	detail: string
	ruleset_id?: number | undefined
	// The kind a `plan` entry stands in for — what the write would do if the plan allows it.
	pending?: DiffKind | undefined
}

const existing_rule_schema = z.looseObject({
	type: z.string(),
	parameters: z.record(z.string(), z.unknown()).optional(),
})
const reference_name_schema = z.looseObject({ include: z.array(z.string()) })
const conditions_schema = z.looseObject({ ref_name: reference_name_schema })
const existing_ruleset_schema = z.looseObject({
	id: z.number(),
	name: z.string(),
	target: z.string(),
	enforcement: z.string(),
	conditions: conditions_schema.nullish(),
	bypass_actors: z.array(z.unknown()).optional(),
	rules: z.array(existing_rule_schema),
})
const contexts_schema = z.array(z.looseObject({ context: z.string() }))

type ExistingRuleset = z.infer<typeof existing_ruleset_schema>
type ExistingRule = z.infer<typeof existing_rule_schema>

// What the reads found. `values` is keyed by `SettingDefinition.key`; a key that is absent was not
// readable. `rulesets` is `undefined` when the list could not be read.
interface RepoSnapshot {
	visibility: string | undefined
	default_branch: string | undefined
	values: ReadonlyMap<string, unknown>
	rulesets: ReadonlyArray<ExistingRuleset> | undefined
	// The setting keys GitHub answered for without a value (403 / 404 / 422, or a field absent from the
	// document), and whether the ruleset list was refused so. A read that failed otherwise (5xx, no
	// answer) is in neither, and stays `unreadable`.
	refused?: ReadonlySet<string> | undefined
	rulesets_refused?: boolean | undefined
	// The parsed body each endpoint answered, keyed by endpoint — what a replacing `PUT` sends back.
	bodies?: ReadonlyMap<string, unknown> | undefined
}

interface DiffInput {
	settings: ReadonlyArray<SettingDefinition>
	rulesets: ReadonlyArray<RulesetDefinition>
	snapshot: RepoSnapshot
	prerequisites: ReadonlySet<Prerequisite>
}

// Where a ruleset entry belongs: the definition's name, and the existing ruleset it was matched to.
interface RulesetScope {
	label: string
	id: number | undefined
}

interface Gated {
	needs: Needs
	requires?: Prerequisite | undefined
}

const ADDITIVE_KINDS: ReadonlySet<DiffKind> = new Set(['add', 'turn-on'])
const DRIFT_KINDS: ReadonlySet<DiffKind> = new Set(['add', 'turn-on', 'turn-off', 'change'])
const REQUIRED_STATUS_CHECKS = 'required_status_checks'
const PUBLIC = 'public'
const UNREADABLE_NOTE = 'could not be read — not necessarily off'
const PLAN_NOTE = 'depends on plan (known at --apply)'
const NOT_DEFINED_NOTE = 'not in the definition (kept)'
const RULESET = 'ruleset'
// `--enforce` clears a josh ruleset's bypass list, which also ends an admin's direct push.
const BYPASS_NOTE = '→ none — ⚠ admins can no longer push past the ruleset directly'
const SONAR_JOB_CHECK = 'SonarQube'
const SONAR_APP_CHECK = 'SonarCloud Code Analysis'
const EXTRA_CHECK_NOTE = 'required here, not by kit (kept)'
// change-scope skips the scan on a PR with no runtime change: the job's check then passes as skipped,
// while the app's check is never reported and stays pending.
const SONAR_APP_NOTE = `${EXTRA_CHECK_NOTE} — ⚠ never reported on a PR whose scan is skipped (a version-only change), which blocks its merge; remove it from the ruleset's required checks — ${SONAR_JOB_CHECK} already waits for the Quality Gate`
const PREREQUISITE_REASONS: Readonly<Record<Prerequisite, string>> = {
	'auto-merge-workflow': 'no auto-merge workflow (.github/workflows/dependabot-auto-merge.yml)',
	'production-workflow': 'no production workflow (.github/workflows/production.yml)',
}
// A boolean flip, keyed `<desired><-<actual>` in JSON; every other difference is a `change`.
const FLIP_KINDS: ReadonlyMap<string, DiffKind> = new Map([
	['true<-false', 'turn-on'],
	['false<-true', 'turn-off'],
])
const COMPARABLE_TYPES: ReadonlySet<string> = new Set(['boolean', 'string', 'number'])

function applies_in(kind: DiffKind, mode: ApplyMode): boolean {
	return mode === 'enforce' ? DRIFT_KINDS.has(kind) : ADDITIVE_KINDS.has(kind)
}

// Whether an entry keeps the report from being clean: drift, or an answer that could not be read.
function is_failing(kind: DiffKind): boolean {
	return DRIFT_KINDS.has(kind) || kind === 'unreadable'
}

function is_comparable(value: unknown): boolean {
	return COMPARABLE_TYPES.has(typeof value) || Array.isArray(value)
}

function compare_values(desired: unknown, actual: unknown): DiffKind {
	if (!is_comparable(actual)) return 'unreadable'
	const desired_text = JSON.stringify(desired)
	const actual_text = JSON.stringify(actual)
	if (desired_text === actual_text) return 'in-sync'

	return FLIP_KINDS.get(`${desired_text}<-${actual_text}`) ?? 'change'
}

function describe(kind: DiffKind, desired: unknown, actual: unknown): string {
	if (kind === 'unreadable') return UNREADABLE_NOTE
	if (kind === 'in-sync') return JSON.stringify(desired)

	return `${JSON.stringify(actual)} → ${JSON.stringify(desired)}`
}

function is_private(visibility: string | undefined): boolean {
	return visibility !== undefined && visibility !== PUBLIC
}

// Why an item cannot hold on this repository, or `undefined` when it can: only a local artifact it
// serves being absent. What GitHub allows is never decided up front — the write tries it.
function skip_reason(item: Gated, prerequisites: ReadonlySet<Prerequisite>): string | undefined {
	if (item.requires === undefined || prerequisites.has(item.requires)) return undefined

	return PREREQUISITE_REASONS[item.requires]
}

// The kind a `plan` entry would stand in for, or `undefined` when nothing is pending. An item whose
// read GitHub refused (403 / 404 / 422, or a field left out) holds no value the repository chose, so the
// write sets it as an addition, in either mode. One whose read failed otherwise (5xx, no answer) may
// hold anything, so it stays unreadable and unwritten.
function pending_of(kind: DiffKind, is_refused: boolean): DiffKind | undefined {
	if (kind !== 'unreadable') return is_failing(kind) ? kind : undefined

	return is_refused ? 'add' : undefined
}

// A private repository's `public-or-paid` item that is not in place reads as `plan`, never as drift:
// only the write can tell whether the plan allows it.
function settle(
	entry: DiffEntry,
	item: Gated,
	visibility: string | undefined,
	is_refused: boolean,
): DiffEntry {
	const pending = pending_of(entry.kind, is_refused)

	if (pending === undefined || item.needs !== 'public-or-paid' || !is_private(visibility)) {
		return entry
	}

	return { ...entry, kind: 'plan', detail: PLAN_NOTE, pending }
}

// Whether a write in `mode` carries the entry out — a `plan` entry by the kind it stands in for.
function writes_in(entry: DiffEntry, mode: ApplyMode): boolean {
	return applies_in(entry.pending ?? entry.kind, mode)
}

function diff_setting(
	definition: SettingDefinition,
	snapshot: RepoSnapshot,
	prerequisites: ReadonlySet<Prerequisite>,
): DiffEntry {
	const base = { area: definition.area, key: definition.key }
	const reason = skip_reason(definition, prerequisites)
	if (reason !== undefined) return { ...base, kind: 'skipped', detail: reason }
	const actual = snapshot.values.get(definition.key)
	const kind = compare_values(definition.desired, actual)
	const entry = { ...base, kind, detail: describe(kind, definition.desired, actual) }

	const is_refused = snapshot.refused?.has(definition.key) === true

	return settle(entry, definition, snapshot.visibility, is_refused)
}

function ruleset_entry(
	scope: RulesetScope,
	key: string,
	kind: DiffKind,
	detail: string,
): DiffEntry {
	return { area: 'ruleset', key: `${scope.label}: ${key}`, kind, detail, ruleset_id: scope.id }
}

function value_entry(
	scope: RulesetScope,
	key: string,
	desired: unknown,
	actual: unknown,
): DiffEntry {
	const kind = compare_values(desired, actual)

	return ruleset_entry(scope, key, kind, describe(kind, desired, actual))
}

function has_rule(ruleset: { rules: ReadonlyArray<{ type: string }> }, type: string): boolean {
	return ruleset.rules.some((rule) => rule.type === type)
}

function includes_of(ruleset: ExistingRuleset): ReadonlyArray<string> {
	return ruleset.conditions?.ref_name.include ?? []
}

function default_branch_references(default_branch: string | undefined): Array<string> {
	const named = default_branch === undefined ? [] : [`refs/heads/${default_branch}`]

	return ['~DEFAULT_BRANCH', '~ALL', ...named]
}

// The ruleset already requiring checks on the default branch — the one the required checks are
// appended to, hand-made or not.
function checks_host(
	rulesets: ReadonlyArray<ExistingRuleset>,
	default_branch: string | undefined,
): ExistingRuleset | undefined {
	const references = default_branch_references(default_branch)

	return rulesets.find(
		(ruleset) =>
			ruleset.target === 'branch' &&
			has_rule(ruleset, REQUIRED_STATUS_CHECKS) &&
			includes_of(ruleset).some((reference) => references.includes(reference)),
	)
}

// Matched by name; a definition carrying required checks is matched to the ruleset that already
// holds the default branch's checks when its namesake does not.
function match_ruleset(
	definition: RulesetDefinition,
	rulesets: ReadonlyArray<ExistingRuleset>,
	default_branch: string | undefined,
): ExistingRuleset | undefined {
	const by_name = rulesets.find((ruleset) => ruleset.name === definition.body.name)
	if (!has_rule(definition.body, REQUIRED_STATUS_CHECKS)) return by_name
	if (by_name !== undefined && has_rule(by_name, REQUIRED_STATUS_CHECKS)) return by_name

	return checks_host(rulesets, default_branch) ?? by_name
}

function contexts_of(value: unknown): Array<string> | undefined {
	const parsed = contexts_schema.safeParse(value)

	return parsed.success ? parsed.data.map((check) => check.context) : undefined
}

function check_entry(
	scope: RulesetScope,
	context: string,
	present: ReadonlyArray<string>,
): DiffEntry {
	return present.includes(context)
		? ruleset_entry(scope, `check ${context}`, 'in-sync', 'required')
		: ruleset_entry(scope, `check ${context}`, 'add', 'missing — appended by --apply')
}

// `SonarQube` is wanted only where the distributed workflow is present, so it stands for that workflow.
function extra_check_note(context: string, wanted: ReadonlyArray<string>): string {
	const is_blocking = context === SONAR_APP_CHECK && wanted.includes(SONAR_JOB_CHECK)

	return is_blocking ? SONAR_APP_NOTE : EXTRA_CHECK_NOTE
}

// Missing checks are added; a check the repository requires beyond kit's is kept and reported.
function diff_checks(scope: RulesetScope, desired: unknown, actual: unknown): Array<DiffEntry> {
	const wanted = contexts_of(desired) ?? []
	const present = contexts_of(actual)
	if (present === undefined) return [ruleset_entry(scope, 'checks', 'unreadable', UNREADABLE_NOTE)]
	const extra = present.filter((context) => !wanted.includes(context))

	return [
		...wanted.map((context) => check_entry(scope, context, present)),
		...extra.map((context) =>
			ruleset_entry(scope, `check ${context}`, 'extra', extra_check_note(context, wanted)),
		),
	]
}

function diff_parameter(
	scope: RulesetScope,
	rule: RulesetRule,
	name: string,
	existing: ExistingRule,
): Array<DiffEntry> {
	const desired = rule.parameters?.[name]
	const actual = existing.parameters?.[name]
	if (name === REQUIRED_STATUS_CHECKS) return diff_checks(scope, desired, actual)

	return [value_entry(scope, `${rule.type}.${name}`, desired, actual)]
}

function diff_rule(
	scope: RulesetScope,
	rule: RulesetRule,
	existing: ExistingRuleset,
): Array<DiffEntry> {
	const found = existing.rules.find((candidate) => candidate.type === rule.type)
	const key = `rule ${rule.type}`
	if (found === undefined) return [ruleset_entry(scope, key, 'add', 'missing — added by --apply')]
	const parameters = Object.keys(rule.parameters ?? {})

	return [
		ruleset_entry(scope, key, 'in-sync', 'present'),
		...parameters.flatMap((name) => diff_parameter(scope, rule, name, found)),
	]
}

function header_entries(
	scope: RulesetScope,
	body: RulesetBody,
	existing: ExistingRuleset,
): Array<DiffEntry> {
	const bypass_count = existing.bypass_actors?.length ?? 0
	const bypass =
		bypass_count === 0
			? []
			: [
					ruleset_entry(
						scope,
						'bypass actors',
						'turn-off',
						`${String(bypass_count)} ${BYPASS_NOTE}`,
					),
				]

	return [
		value_entry(scope, 'target', body.target, existing.target),
		value_entry(scope, 'enforcement', body.enforcement, existing.enforcement),
		value_entry(scope, 'include', body.conditions.ref_name.include, includes_of(existing)),
		...bypass,
	]
}

function diff_ruleset(body: RulesetBody, existing: ExistingRuleset): Array<DiffEntry> {
	const label = existing.name === body.name ? body.name : `${body.name} (in ${existing.name})`
	const scope = { label, id: existing.id }
	const extra_rules = existing.rules.filter((rule) => !has_rule(body, rule.type))

	return [
		...header_entries(scope, body, existing),
		...body.rules.flatMap((rule) => diff_rule(scope, rule, existing)),
		...extra_rules.map((rule) =>
			ruleset_entry(scope, `rule ${rule.type}`, 'extra', NOT_DEFINED_NOTE),
		),
	]
}

function diff_definition(definition: RulesetDefinition, snapshot: RepoSnapshot): Array<DiffEntry> {
	const scope = { label: definition.body.name, id: undefined }

	if (snapshot.rulesets === undefined) {
		return [ruleset_entry(scope, 'ruleset', 'unreadable', UNREADABLE_NOTE)]
	}

	const existing = match_ruleset(definition, snapshot.rulesets, snapshot.default_branch)

	if (existing === undefined) {
		return [ruleset_entry(scope, 'ruleset', 'add', 'missing — created by --apply')]
	}

	return diff_ruleset(definition.body, existing)
}

function extra_rulesets(
	definitions: ReadonlyArray<RulesetDefinition>,
	snapshot: RepoSnapshot,
): Array<DiffEntry> {
	const rulesets = snapshot.rulesets ?? []
	const matched = new Set(
		definitions.map(
			(definition) => match_ruleset(definition, rulesets, snapshot.default_branch)?.id,
		),
	)

	return rulesets
		.filter((ruleset) => !matched.has(ruleset.id))
		.map((ruleset) =>
			ruleset_entry({ label: ruleset.name, id: ruleset.id }, RULESET, 'extra', NOT_DEFINED_NOTE),
		)
}

function skipped_entry(name: string, reason: string): DiffEntry {
	return ruleset_entry({ label: name, id: undefined }, RULESET, 'skipped', reason)
}

function diff_rulesets(
	definitions: ReadonlyArray<RulesetDefinition>,
	snapshot: RepoSnapshot,
	prerequisites: ReadonlySet<Prerequisite>,
): Array<DiffEntry> {
	const gated = definitions.map((definition) => ({
		definition,
		reason: skip_reason(definition, prerequisites),
	}))
	const applicable = gated.flatMap(({ definition, reason }) =>
		reason === undefined ? [definition] : [],
	)
	const skipped = gated.flatMap(({ definition, reason }) =>
		reason === undefined ? [] : [skipped_entry(definition.body.name, reason)],
	)
	// Only the list read can be refused: an entry unread inside a ruleset that was read stays unreadable.
	const is_refused = snapshot.rulesets === undefined && snapshot.rulesets_refused === true
	const compared = applicable.flatMap((definition) =>
		diff_definition(definition, snapshot).map((entry) =>
			settle(entry, definition, snapshot.visibility, is_refused),
		),
	)

	return [...compared, ...skipped, ...extra_rulesets(definitions, snapshot)]
}

function diff_repo(input: DiffInput): Array<DiffEntry> {
	const { settings, rulesets, snapshot, prerequisites } = input

	return [
		...settings.map((definition) => diff_setting(definition, snapshot, prerequisites)),
		...diff_rulesets(rulesets, snapshot, prerequisites),
	]
}

function has_failure(entries: ReadonlyArray<DiffEntry>): boolean {
	return entries.some((entry) => is_failing(entry.kind))
}

const repo_diff_logic = {
	existing_ruleset_schema,
	applies_in,
	writes_in,
	is_failing,
	compare_values,
	skip_reason,
	match_ruleset,
	diff_setting,
	diff_rulesets,
	diff_repo,
	has_failure,
}

export type { ApplyMode, DiffEntry, DiffInput, DiffKind, ExistingRuleset, RepoSnapshot }
export { repo_diff_logic }
