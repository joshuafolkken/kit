import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'
import type { SettingDefinition } from './repo-definition'
import { repo_diff_logic, type ExistingRuleset } from './repo-diff-logic'
import type { ApiRead } from './required-checks-logic'

// Turn `gh api` answers into the values `repo-diff-logic.ts` compares. Pure: the reads are in
// `repo-snapshot.ts`. Every answer that is not the expected document reads as `undefined` — not
// readable — and never as `off`, except where GitHub's own answer for `off` is a 404.

const NOT_FOUND_STATUS = 404
// GitHub's status words, read as the booleans the definition holds.
const STATUS_WORDS: ReadonlyMap<string, boolean> = new Map([
	['enabled', true],
	['disabled', false],
	['configured', true],
	['not-configured', false],
])
const ruleset_list_schema = z.array(z.looseObject({ id: z.number() }))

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

// The values of every setting the reads answered; a setting whose read gave no value is left out.
function values_of(
	settings: ReadonlyArray<SettingDefinition>,
	reads: ReadonlyMap<string, ApiRead>,
): Map<string, unknown> {
	const answered = settings.flatMap((setting) => {
		const read = reads.get(setting.endpoint)

		return read === undefined ? [] : [[setting.key, value_from(setting, read)] as const]
	})

	return new Map(answered.filter(([, value]) => value !== undefined))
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

	return parsed.success ? parsed.data.map((ruleset) => ruleset.id) : undefined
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

const repo_snapshot_logic = {
	value_from,
	values_of,
	bodies_of,
	string_field,
	parse_ruleset_ids,
	parse_ruleset,
	all_rulesets,
}

export { repo_snapshot_logic }
