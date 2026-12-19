import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'
import {
	repo_definition,
	type RulesetBody,
	type RulesetDefinition,
	type RulesetRule,
	type SettingDefinition,
	type SettingValue,
} from './repo-definition'
import {
	repo_diff_logic,
	type ApplyMode,
	type DiffEntry,
	type ExistingRuleset,
	type RepoSnapshot,
} from './repo-diff-logic'
import { required_checks_logic, type RequiredCheck } from './required-checks-logic'

// The writes `josh repo:apply --apply` sends, planned from the diff, and how each answer is read.
// Pure: `repo-write.ts` sends them.
//
// - additive (`--apply`) carries out `add` / `turn-on` entries only; `--enforce --apply` carries out
//   `turn-off` / `change` too. A `plan` entry is carried out by the kind it stands in for.
// - One request per endpoint, in definition order: the repository fields and `security_and_analysis`
//   share one `PATCH`, so merge methods turned on and off land together.
// - A ruleset `PUT` replaces `rules` wholesale, so its body is built from the rules as read: additive
//   appends the missing rules and checks; enforce replaces the definition's rules and keeps every
//   extra rule and required check.

type WriteMethod = 'PATCH' | 'PUT' | 'POST' | 'DELETE'
type WriteBody = Record<string, unknown>

// One request. `endpoint` is the path under `repos/{owner}/{repo}` (`''` is the repository), `keys`
// the diff entries it carries out (what the read-back checks). `plan_only` marks a request whose every
// item needs a public repository or a paid plan, so a 403 / 404 / 422 is the plan's answer, not a
// failure.
// `fallback` is the same request without those items, sent when the mixed one is refused.
interface WriteRequest {
	method: WriteMethod
	endpoint: string
	label: string
	body: WriteBody | undefined
	keys: ReadonlyArray<string>
	plan_only: boolean
	fallback?: WriteRequest | undefined
	is_async?: boolean | undefined
	on_conflict?: string | undefined
}

type RequestBase = Pick<WriteRequest, 'endpoint' | 'label' | 'keys' | 'plan_only'>

// `plan` is a write the plan refused or silently ignored (read back unchanged); `skipped` a write
// GitHub declined for a stated reason. Neither fails the run; `failed` does.
type WriteStatus = 'applied' | 'accepted' | 'plan' | 'skipped' | 'failed'

interface WriteResult {
	label: string
	keys: ReadonlyArray<string>
	status: WriteStatus
	detail: string
}

interface WriteInput {
	settings: ReadonlyArray<SettingDefinition>
	rulesets: ReadonlyArray<RulesetDefinition>
	snapshot: RepoSnapshot
	entries: ReadonlyArray<DiffEntry>
	mode: ApplyMode
}

interface RuleLike {
	type: string
	parameters?: Record<string, unknown> | undefined
}

const REPOSITORY_ENDPOINT = ''
const CODE_SCANNING_ENDPOINT = 'code-scanning/default-setup'
const RULESETS_ENDPOINT = 'rulesets'
const RULESET_AREA = 'ruleset'
const REQUIRED_STATUS_CHECKS = 'required_status_checks'
const PUBLIC_OR_PAID = 'public-or-paid'
const TOGGLE_FIELD = 'enabled'
const FORBIDDEN_STATUS = 403
const NOT_FOUND_STATUS = 404
const CONFLICT_STATUS = 409
const UNPROCESSABLE_STATUS = 422
// The refusals a plan answers with, the same set the read takes as refused.
const PLAN_STATUSES: ReadonlySet<number> = new Set([
	FORBIDDEN_STATUS,
	NOT_FOUND_STATUS,
	UNPROCESSABLE_STATUS,
])
const CODE_SCANNING_CONFLICT =
	'an advanced CodeQL workflow is set up, so default setup is left alone (HTTP 409)'
const PLAN_NOTE = 'not available on this plan'
const UNCHANGED_NOTE = 'accepted but read back unchanged — not available on this plan'
// Fields a replacing `PUT` sends back as read: `actions/permissions` would otherwise reset them.
const CARRIED_FIELDS: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
	['actions/permissions', ['enabled', 'allowed_actions']],
])
// GitHub's status words for a boolean, per body: `[on, off]`.
const ANALYSIS_WORDS: readonly [string, string] = ['enabled', 'disabled']
const SETUP_WORDS: readonly [string, string] = ['configured', 'not-configured']
const GRAPHQL_LABEL = 'repository (GraphQL)'
const UPDATE_REPOSITORY_MUTATION =
	'mutation($input:UpdateRepositoryInput!){updateRepository(input:$input){repository{id}}}'
const checks_schema = z.array(
	z.looseObject({ context: z.string(), integration_id: z.number().optional() }),
)
// A GraphQL error carries `message`; a REST validation error (`resource`, `code`, `field`) may not.
const graphql_error_schema = z.looseObject({ message: z.string().optional() })
const refusal_schema = z.looseObject({
	message: z.string().optional(),
	errors: z.array(graphql_error_schema).optional(),
})

type Refusal = z.infer<typeof refusal_schema>

function wire_value(value: SettingValue, words: readonly [string, string]): string {
	if (typeof value === 'string') return value

	return value ? words[0] : words[1]
}

function is_open(item: SettingDefinition): boolean {
	return item.needs !== PUBLIC_OR_PAID
}

function repository_body(items: ReadonlyArray<SettingDefinition>): WriteBody {
	const fields = items.filter((item) => item.area === 'repository')
	const analysis = items.filter((item) => item.area === 'security-analysis')
	const analysis_body = Object.fromEntries(
		analysis.map((item) => [item.key, { status: wire_value(item.desired, ANALYSIS_WORDS) }]),
	)
	const security = analysis.length === 0 ? {} : { security_and_analysis: analysis_body }

	return { ...Object.fromEntries(fields.map((item) => [item.key, item.desired])), ...security }
}

function field_body(
	items: ReadonlyArray<SettingDefinition>,
	words: readonly [string, string] | undefined,
): WriteBody {
	return Object.fromEntries(
		items.map((item) => [
			item.field ?? item.key,
			words === undefined ? item.desired : wire_value(item.desired, words),
		]),
	)
}

function carried(endpoint: string, snapshot: RepoSnapshot): WriteBody {
	const body = snapshot.bodies?.get(endpoint)
	if (!json_value.is_record(body)) return {}
	const fields = CARRIED_FIELDS.get(endpoint) ?? []

	return Object.fromEntries(
		fields.flatMap((field) => (body[field] === undefined ? [] : [[field, body[field]]])),
	)
}

// The node id the GraphQL read selected beside the settings — what `updateRepository` is addressed by.
function repository_id(snapshot: RepoSnapshot): unknown {
	let value = snapshot.bodies?.get(repo_definition.GRAPHQL_ENDPOINT)

	for (const name of [...repo_definition.GRAPHQL_REPOSITORY_PATH.split('.'), 'id']) {
		value = json_value.is_record(value) ? value[name] : undefined
	}

	return value
}

// The `graphql` settings as one `updateRepository` mutation; each key is its input field.
function graphql_body(items: ReadonlyArray<SettingDefinition>, snapshot: RepoSnapshot): WriteBody {
	const fields = Object.fromEntries(items.map((item) => [item.key, item.desired]))
	const input = { repositoryId: repository_id(snapshot), ...fields }

	return { query: UPDATE_REPOSITORY_MUTATION, variables: { input } }
}

// A status toggle (`vulnerability-alerts`, `immutable-releases`, …): `PUT` turns it on, `DELETE` off.
function is_toggle(items: ReadonlyArray<SettingDefinition>): boolean {
	return items.every((item) => item.field === undefined || item.field === TOGGLE_FIELD)
}

function toggle_method(items: ReadonlyArray<SettingDefinition>): WriteMethod {
	return items.every((item) => item.desired === true) ? 'PUT' : 'DELETE'
}

// A plain REST endpoint: a status toggle, or a document a `PUT` replaces.
function document_request(
	base: RequestBase,
	items: ReadonlyArray<SettingDefinition>,
	snapshot: RepoSnapshot,
): WriteRequest {
	if (is_toggle(items)) return { ...base, method: toggle_method(items), body: undefined }

	return {
		...base,
		method: 'PUT',
		body: { ...carried(base.endpoint, snapshot), ...field_body(items, undefined) },
	}
}

function endpoint_request(
	endpoint: string,
	items: ReadonlyArray<SettingDefinition>,
	snapshot: RepoSnapshot,
): WriteRequest {
	const keys = items.map((item) => item.key)
	const base = { endpoint, label: endpoint, keys, plan_only: items.every((item) => !is_open(item)) }

	if (endpoint === REPOSITORY_ENDPOINT) {
		return { ...base, method: 'PATCH', label: 'repository', body: repository_body(items) }
	}

	if (endpoint === CODE_SCANNING_ENDPOINT) {
		const body = field_body(items, SETUP_WORDS)

		return { ...base, method: 'PATCH', body, is_async: true, on_conflict: CODE_SCANNING_CONFLICT }
	}

	if (endpoint === repo_definition.GRAPHQL_ENDPOINT) {
		return { ...base, method: 'POST', label: GRAPHQL_LABEL, body: graphql_body(items, snapshot) }
	}

	return document_request(base, items, snapshot)
}

// A request mixing open items with plan-dependent ones carries the open part as its fallback.
function with_fallback(
	endpoint: string,
	items: ReadonlyArray<SettingDefinition>,
	snapshot: RepoSnapshot,
): WriteRequest {
	const request = endpoint_request(endpoint, items, snapshot)
	const open = items.filter((item) => is_open(item))
	if (open.length === 0 || open.length === items.length) return request

	return { ...request, fallback: endpoint_request(endpoint, open, snapshot) }
}

function pending_settings(input: WriteInput): Array<SettingDefinition> {
	const keys = new Set(
		input.entries
			.filter((entry) => entry.area !== RULESET_AREA)
			.filter((entry) => repo_diff_logic.writes_in(entry, input.mode))
			.map((entry) => entry.key),
	)

	return input.settings.filter((setting) => keys.has(setting.key))
}

// Each plan-dependent repository field goes alone, so its refusal carries its own reason and holds
// back no other field; the rest share one request per endpoint.
function group_of(setting: SettingDefinition): string {
	if (setting.endpoint !== REPOSITORY_ENDPOINT || is_open(setting)) return setting.endpoint

	return `${setting.endpoint}#${setting.key}`
}

function setting_requests(input: WriteInput): Array<WriteRequest> {
	const groups = new Map<string, Array<SettingDefinition>>()

	for (const setting of pending_settings(input)) {
		const group = group_of(setting)

		groups.set(group, [...(groups.get(group) ?? []), setting])
	}

	return [...groups.values()].map((items) =>
		with_fallback(items[0]?.endpoint ?? REPOSITORY_ENDPOINT, items, input.snapshot),
	)
}

function checks_of(rule: RuleLike | undefined): Array<RequiredCheck> {
	const parsed = checks_schema.safeParse(rule?.parameters?.[REQUIRED_STATUS_CHECKS])

	return parsed.success ? parsed.data : []
}

function rule_of(rules: ReadonlyArray<RuleLike>, type: string): RuleLike | undefined {
	return rules.find((rule) => rule.type === type)
}

// `rule` gains every required check of `source` it lacks, each as `source` carries it.
function merge_checks<Rule extends RuleLike>(rule: Rule, source: RuleLike | undefined): Rule {
	const present = new Set(checks_of(rule).map((check) => check.context))
	const missing = checks_of(source).filter((check) => !present.has(check.context))

	return required_checks_logic.with_added_checks(rule, missing)
}

function additive_body(body: RulesetBody, existing: ExistingRuleset): WriteBody {
	const kept = existing.rules.map((rule) => merge_checks(rule, rule_of(body.rules, rule.type)))
	const added = body.rules.filter((rule) => rule_of(existing.rules, rule.type) === undefined)

	return { rules: [...kept, ...added] }
}

// The definition's header and rules, an empty bypass list, and every rule and required check the
// repository holds beyond the definition kept as read.
function enforced_body(body: RulesetBody, existing: ExistingRuleset): WriteBody {
	const extra = existing.rules.filter((rule) => rule_of(body.rules, rule.type) === undefined)
	const rules = body.rules.map((rule): RulesetRule =>
		merge_checks(rule, rule_of(existing.rules, rule.type)),
	)
	const { target, enforcement, conditions } = body

	return { target, enforcement, conditions, bypass_actors: [], rules: [...rules, ...extra] }
}

function in_scope(
	entry: DiffEntry,
	definition: RulesetDefinition,
	existing: ExistingRuleset | undefined,
): boolean {
	if (entry.area !== RULESET_AREA) return false
	if (existing === undefined) return entry.key === `${definition.body.name}: ruleset`

	return entry.ruleset_id === existing.id
}

function ruleset_request(definition: RulesetDefinition, input: WriteInput): Array<WriteRequest> {
	const { snapshot, mode } = input
	const existing = repo_diff_logic.match_ruleset(
		definition,
		snapshot.rulesets ?? [],
		snapshot.default_branch,
	)
	const keys = input.entries
		.filter((entry) => in_scope(entry, definition, existing))
		.filter((entry) => repo_diff_logic.writes_in(entry, mode))
		.map((entry) => entry.key)
	if (keys.length === 0) return []
	const is_plan_only = definition.needs === PUBLIC_OR_PAID
	const base = { keys, plan_only: is_plan_only, label: `ruleset ${definition.body.name}` }

	if (existing === undefined) {
		return [{ ...base, method: 'POST', endpoint: RULESETS_ENDPOINT, body: { ...definition.body } }]
	}

	const body =
		mode === 'enforce'
			? enforced_body(definition.body, existing)
			: additive_body(definition.body, existing)

	return [{ ...base, method: 'PUT', endpoint: `${RULESETS_ENDPOINT}/${String(existing.id)}`, body }]
}

// Every request, settings first in definition order, then the rulesets.
function plan_writes(input: WriteInput): Array<WriteRequest> {
	return [
		...setting_requests(input),
		...input.rulesets.flatMap((definition) => ruleset_request(definition, input)),
	]
}

function result_of(
	request: WriteRequest,
	status: WriteStatus,
	detail: string,
	keys: ReadonlyArray<string> = request.keys,
): WriteResult {
	return { label: `${request.method} ${request.label}`, keys, status, detail }
}

function success_result(request: WriteRequest): WriteResult {
	return result_of(request, request.is_async === true ? 'accepted' : 'applied', '')
}

function is_plan_status(status: number | undefined): boolean {
	return status !== undefined && PLAN_STATUSES.has(status)
}

function status_text(status: number | undefined): string {
	return status === undefined ? 'no answer' : `HTTP ${String(status)}`
}

// The message GitHub's refusal carried — a REST error document's `message`, or a GraphQL `errors`
// entry's — or `undefined` when the body holds neither.
function said_in(refusal: Refusal): string | undefined {
	return refusal.message ?? refusal.errors?.[0]?.message
}

function refusal_message(body = ''): string | undefined {
	const parsed = refusal_schema.safeParse(json_value.parse_or_undefined(body))

	return parsed.success ? said_in(parsed.data) : undefined
}

// The status, then GitHub's own words for the refusal, else `note`.
function reason_of(status: number | undefined, message: string | undefined, note?: string): string {
	const said = message ?? note

	return said === undefined ? status_text(status) : `${status_text(status)} — ${said}`
}

// 409 with a stated meaning is `skipped`; 403 / 404 / 422 on a plan-only request is `plan`; anything else
// — a 403 on an admin endpoint, a 5xx, no answer — fails the run. `message` is GitHub's refusal.
function failure_result(
	request: WriteRequest,
	status: number | undefined,
	message?: string,
): WriteResult {
	if (status === CONFLICT_STATUS && request.on_conflict !== undefined) {
		return result_of(request, 'skipped', request.on_conflict)
	}

	if (is_plan_status(status) && request.plan_only) {
		return result_of(request, 'plan', reason_of(status, message, PLAN_NOTE))
	}

	return result_of(request, 'failed', reason_of(status, message))
}

// The open part to resend when a mixed request was refused for its plan-dependent items.
function retry_of(request: WriteRequest, status: number | undefined): WriteRequest | undefined {
	return is_plan_status(status) ? request.fallback : undefined
}

// The plan-dependent part of a refused request its fallback leaves out.
function plan_remainder(
	request: WriteRequest,
	retry: WriteRequest,
	status: number | undefined,
	message?: string,
): WriteResult {
	const keys = request.keys.filter((key) => !retry.keys.includes(key))

	return result_of(request, 'plan', reason_of(status, message, PLAN_NOTE), keys)
}

function is_still_pending(key: string, after: ReadonlyArray<DiffEntry>, mode: ApplyMode): boolean {
	return after.some((entry) => entry.key === key && repo_diff_logic.writes_in(entry, mode))
}

// A write GitHub accepted whose value reads back unchanged was ignored by the plan, not applied.
function read_back_one(
	result: WriteResult,
	after: ReadonlyArray<DiffEntry>,
	mode: ApplyMode,
): Array<WriteResult> {
	if (result.status !== 'applied') return [result]
	const unchanged = result.keys.filter((key) => is_still_pending(key, after, mode))
	if (unchanged.length === 0) return [result]
	const changed = result.keys.filter((key) => !unchanged.includes(key))
	const applied = changed.length === 0 ? [] : [{ ...result, keys: changed }]

	return [...applied, { ...result, keys: unchanged, status: 'plan', detail: UNCHANGED_NOTE }]
}

function read_back(
	results: ReadonlyArray<WriteResult>,
	after: ReadonlyArray<DiffEntry>,
	mode: ApplyMode,
): Array<WriteResult> {
	return results.flatMap((result) => read_back_one(result, after, mode))
}

// A failed write, or anything left unreadable, fails the run; `plan` and `skipped` do not.
function has_write_failure(
	results: ReadonlyArray<WriteResult>,
	after: ReadonlyArray<DiffEntry>,
): boolean {
	return (
		results.some((result) => result.status === 'failed') ||
		after.some((entry) => entry.kind === 'unreadable')
	)
}

const repo_write_logic = {
	plan_writes,
	success_result,
	failure_result,
	refusal_message,
	retry_of,
	plan_remainder,
	read_back,
	has_write_failure,
}

export type { WriteInput, WriteMethod, WriteRequest, WriteResult, WriteStatus }
export { repo_write_logic }
