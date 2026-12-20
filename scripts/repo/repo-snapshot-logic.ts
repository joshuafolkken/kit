import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'
import { repo_definition, type SettingDefinition } from './repo-definition'
import { repo_diff_logic, type ExistingRuleset } from './repo-diff-logic'
import type { ApiRead } from './required-checks-logic'

// Turn `gh api` answers into the values `repo-diff-logic.ts` compares. Pure: the reads are in
// `repo-snapshot.ts`. Every answer that is not the expected document reads as `undefined` — not
// readable — and never as `off`, except where GitHub's own answer for `off` is a 404.

const NOT_FOUND_STATUS = 404
const FORBIDDEN_STATUS = 403
const UNPROCESSABLE_STATUS = 422
// GitHub's own answer that the read is not for this repository (its plan or visibility) — unlike a
// 5xx or no answer, which says nothing about what the repository holds.
const REFUSED_STATUSES: ReadonlySet<number> = new Set([
	FORBIDDEN_STATUS,
	NOT_FOUND_STATUS,
	UNPROCESSABLE_STATUS,
])
// GitHub's status words, read as the booleans the definition holds.
const STATUS_WORDS: ReadonlyMap<string, boolean> = new Map([
	['enabled', true],
	['disabled', false],
	['configured', true],
	['not-configured', false],
])
const VULNERABILITY_ALERTS = 'vulnerability-alerts'
const SECURITY_FIXES = 'automated-security-fixes'
// The list also carries rulesets inherited from the organization, which `repos/{o}/{r}/rulesets/<id>`
// cannot write; only the repository's own are compared.
const REPOSITORY_SOURCE = 'Repository'
const ruleset_list_schema = z.array(
	z.looseObject({ id: z.number(), source_type: z.string().optional() }),
)

// A status-only endpoint (`vulnerability-alerts`) answers 204 when on and 404 when off; any other
// failure is not an answer.
function presence_value(read: ApiRead): boolean | undefined {
	if (read.kind === 'body') return true

	return read.status === NOT_FOUND_STATUS ? false : undefined
}

function field_at(body: unknown, field: string): unknown {
	let value = body

	for (const name of field.split('.')) {
		value = json_value.is_record(value) ? value[name] : undefined
	}

	return value
}

function normalize(value: unknown): unknown {
	return typeof value === 'string' ? (STATUS_WORDS.get(value) ?? value) : value
}

function value_from(definition: SettingDefinition, read: ApiRead): unknown {
	if (definition.field === undefined) return presence_value(read)
	if (read.kind === 'failed') return undefined

	return normalize(field_at(json_value.parse_or_undefined(read.stdout), definition.field))
}

// Security updates cannot be on while vulnerability alerts are off, and GitHub answers their read
// with 404 then: with the alerts read off, security updates read off too, so the additive write
// plans both PUTs (alerts first) rather than leaving security updates unreadable and unwritten.
function with_security_fixes_off(values: Map<string, unknown>): Map<string, unknown> {
	if (values.get(VULNERABILITY_ALERTS) === false) values.set(SECURITY_FIXES, false)

	return values
}

// The values of every setting the reads answered; a setting whose read gave no value is left out.
function values_of(
	settings: ReadonlyArray<SettingDefinition>,
	reads: ReadonlyMap<string, ApiRead>,
): Map<string, unknown> {
	const answered = settings.flatMap((setting) => {
		const read = reads.get(setting.endpoint)

		return read === undefined ? [] : [[setting.key, value_from(setting, read)] as const]
	})

	return with_security_fixes_off(new Map(answered.filter(([, value]) => value !== undefined)))
}

function is_refused(read: ApiRead): boolean {
	return read.kind === 'failed' && read.status !== undefined && REFUSED_STATUSES.has(read.status)
}

// A document that was read but does not carry the field (an empty `security_and_analysis`).
function lacks_field(definition: SettingDefinition, read: ApiRead): boolean {
	if (read.kind === 'failed' || definition.field === undefined) return false
	const body = json_value.parse_or_undefined(read.stdout)

	return json_value.is_record(body) && (field_at(body, definition.field) ?? undefined) === undefined
}

// The settings GitHub answered for without a value: refused, or absent from the document it sent.
// Only these may be written blind; a read that failed otherwise stays unreadable.
function refused_keys(
	settings: ReadonlyArray<SettingDefinition>,
	reads: ReadonlyMap<string, ApiRead>,
): Set<string> {
	const refused = settings.filter((setting) => {
		const read = reads.get(setting.endpoint)

		return read !== undefined && (is_refused(read) || lacks_field(setting, read))
	})

	return new Set(refused.map((setting) => setting.key))
}

// The parsed body of every read that answered one.
function bodies_of(reads: ReadonlyMap<string, ApiRead>): Map<string, unknown> {
	const bodies = new Map<string, unknown>()

	for (const [endpoint, read] of reads) {
		if (read.kind === 'body') bodies.set(endpoint, json_value.parse_or_undefined(read.stdout))
	}

	return bodies
}

function string_field(read: ApiRead, field: string): string | undefined {
	if (read.kind === 'failed') return undefined
	const value = field_at(json_value.parse_or_undefined(read.stdout), field)

	return typeof value === 'string' ? value : undefined
}

// `GET repos/{owner}/{repo}/rulesets` lists ids only — the rules come from one read per ruleset.
function parse_ruleset_ids(stdout: string | undefined): Array<number> | undefined {
	if (stdout === undefined) return undefined
	const parsed = ruleset_list_schema.safeParse(json_value.parse_or_undefined(stdout))

	if (!parsed.success) return undefined

	return parsed.data
		.filter((ruleset) => (ruleset.source_type ?? REPOSITORY_SOURCE) === REPOSITORY_SOURCE)
		.map((ruleset) => ruleset.id)
}

function parse_ruleset(stdout: string | undefined): ExistingRuleset | undefined {
	if (stdout === undefined) return undefined
	const parsed = repo_diff_logic.existing_ruleset_schema.safeParse(
		json_value.parse_or_undefined(stdout),
	)

	return parsed.success ? parsed.data : undefined
}

// One unreadable ruleset leaves the whole list unreadable: a partial list would report a ruleset
// that exists as missing.
function all_rulesets(
	rulesets: ReadonlyArray<ExistingRuleset | undefined>,
): Array<ExistingRuleset> | undefined {
	const read = rulesets.flatMap((ruleset) => (ruleset === undefined ? [] : [ruleset]))

	return read.length === rulesets.length ? read : undefined
}

// The one GraphQL read: the repository's node id (what `updateRepository` is addressed by) and every
// `graphql` setting, selected by its key. `repo` is `owner/name`.
function graphql_read_body(repo: string, settings: ReadonlyArray<SettingDefinition>): string {
	const separator = repo.indexOf('/')
	const owner = repo.slice(0, separator)
	const name = repo.slice(separator + 1)
	const keys = settings
		.filter((setting) => setting.endpoint === repo_definition.GRAPHQL_ENDPOINT)
		.map((setting) => setting.key)
	const selection = ['id', ...keys].join(' ')
	const query = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${selection}}}`

	return JSON.stringify({ query, variables: { owner, name } })
}

const repo_snapshot_logic = {
	graphql_read_body,
	value_from,
	values_of,
	is_refused,
	refused_keys,
	bodies_of,
	string_field,
	parse_ruleset_ids,
	parse_ruleset,
	all_rulesets,
}

export { repo_snapshot_logic }
