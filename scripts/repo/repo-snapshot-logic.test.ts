import { describe, expect, it } from 'vitest'
import { repo_definition, type SettingDefinition } from './repo-definition'
import { repo_snapshot_logic } from './repo-snapshot-logic'
import type { ApiRead } from './required-checks-logic'

const NOT_FOUND = 404
const FORBIDDEN = 403
const VULNERABILITY_ALERTS_ENDPOINT = 'vulnerability-alerts'
const SECRET_SCANNING: SettingDefinition = {
	key: 'secret_scanning',
	area: 'security-analysis',
	endpoint: '',
	field: 'security_and_analysis.secret_scanning.status',
	desired: true,
	needs: 'public-or-paid',
}
const VULNERABILITY_ALERTS: SettingDefinition = {
	key: VULNERABILITY_ALERTS_ENDPOINT,
	area: 'security-toggle',
	endpoint: VULNERABILITY_ALERTS_ENDPOINT,
	field: undefined,
	desired: true,
	needs: 'any',
}
const SECURITY_FIXES_ENDPOINT = 'automated-security-fixes'
const SECURITY_FIXES: SettingDefinition = {
	...VULNERABILITY_ALERTS,
	key: SECURITY_FIXES_ENDPOINT,
	endpoint: SECURITY_FIXES_ENDPOINT,
	field: 'enabled',
}

// GitHub answers the security-updates read with 404 while the alerts are off.
describe('repo_snapshot_logic.values_of — security updates behind the alerts', () => {
	it('reads security updates as off when the alerts read off and their own read failed', () => {
		const alerts_off = new Map([
			[VULNERABILITY_ALERTS_ENDPOINT, { kind: 'failed' as const, status: NOT_FOUND }],
			[SECURITY_FIXES_ENDPOINT, { kind: 'failed' as const, status: NOT_FOUND }],
		])

		expect(
			repo_snapshot_logic.values_of([VULNERABILITY_ALERTS, SECURITY_FIXES], alerts_off),
		).toStrictEqual(
			new Map([
				[VULNERABILITY_ALERTS_ENDPOINT, false],
				[SECURITY_FIXES_ENDPOINT, false],
			]),
		)
	})
})

describe('repo_snapshot_logic.values_of / bodies_of', () => {
	const reads = new Map([
		[
			'',
			{
				kind: 'body' as const,
				stdout: '{"security_and_analysis":{"secret_scanning":{"status":"enabled"}}}',
			},
		],
		[VULNERABILITY_ALERTS_ENDPOINT, { kind: 'failed' as const, status: FORBIDDEN }],
	])

	// A forbidden status-only read is not an answer, so the setting is left out rather than `off`.
	it('keeps the value of every setting whose read answered one', () => {
		expect(
			repo_snapshot_logic.values_of([SECRET_SCANNING, VULNERABILITY_ALERTS], reads),
		).toStrictEqual(new Map([['secret_scanning', true]]))
	})

	// A replacing `PUT` sends fields of these bodies back as read.
	it('keeps the parsed body of every read that answered', () => {
		expect(repo_snapshot_logic.bodies_of(reads)).toStrictEqual(
			new Map([['', { security_and_analysis: { secret_scanning: { status: 'enabled' } } }]]),
		)
	})
})

const RULESET_BODY = {
	id: 7,
	name: 'main',
	target: 'branch',
	enforcement: 'active',
	conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
	rules: [{ type: 'deletion' }],
}

function body(value: unknown): { kind: 'body'; stdout: string } {
	return { kind: 'body', stdout: JSON.stringify(value) }
}

describe('repo_snapshot_logic.value_from', () => {
	it('reads a dotted field and turns a status word into a boolean', () => {
		const read = body({ security_and_analysis: { secret_scanning: { status: 'enabled' } } })

		expect(repo_snapshot_logic.value_from(SECRET_SCANNING, read)).toBe(true)
	})

	it('reads an absent field as unreadable', () => {
		expect(repo_snapshot_logic.value_from(SECRET_SCANNING, body({}))).toBeUndefined()
	})

	it('reads a failed request as unreadable, never as off', () => {
		const failed = { kind: 'failed', status: FORBIDDEN } as const

		expect(repo_snapshot_logic.value_from(SECRET_SCANNING, failed)).toBeUndefined()
	})

	// GitHub answers a status-only endpoint with 204 when on and 404 when off.
	it('reads a status-only endpoint by its status', () => {
		const on = { kind: 'body', stdout: '' } as const
		const off = { kind: 'failed', status: NOT_FOUND } as const
		const denied = { kind: 'failed', status: FORBIDDEN } as const

		expect(repo_snapshot_logic.value_from(VULNERABILITY_ALERTS, on)).toBe(true)
		expect(repo_snapshot_logic.value_from(VULNERABILITY_ALERTS, off)).toBe(false)
		expect(repo_snapshot_logic.value_from(VULNERABILITY_ALERTS, denied)).toBeUndefined()
	})
})

const BAD_GATEWAY = 502
const CODE_SCANNING: SettingDefinition = {
	...SECRET_SCANNING,
	key: 'code-scanning-default-setup',
	endpoint: 'code-scanning/default-setup',
	field: 'state',
}

// Only GitHub's own refusal, or a field absent from a document it sent, may be written blind.
describe('repo_snapshot_logic.refused_keys / is_refused', () => {
	it('names the settings refused or absent, never one whose read failed otherwise', () => {
		const settings = [SECRET_SCANNING, CODE_SCANNING]
		const refused = new Map<string, ApiRead>([
			['', body({ security_and_analysis: {} })],
			[CODE_SCANNING.endpoint, { kind: 'failed' as const, status: FORBIDDEN }],
		])
		const failed = new Map<string, ApiRead>([
			['', body({ security_and_analysis: {} })],
			[CODE_SCANNING.endpoint, { kind: 'failed' as const, status: BAD_GATEWAY }],
		])

		expect(repo_snapshot_logic.refused_keys(settings, refused)).toStrictEqual(
			new Set([SECRET_SCANNING.key, CODE_SCANNING.key]),
		)
		expect(repo_snapshot_logic.refused_keys(settings, failed)).toStrictEqual(
			new Set([SECRET_SCANNING.key]),
		)
	})

	it('takes a 403 / 404 / 422 as refused, and a 5xx, no answer or unparsed body as not', () => {
		const refused = [FORBIDDEN, NOT_FOUND, 422].map(
			(status) => ({ kind: 'failed', status }) as const,
		)
		const unanswered = [BAD_GATEWAY, undefined].map(
			(status) => ({ kind: 'failed', status }) as const,
		)

		for (const read of refused) expect(repo_snapshot_logic.is_refused(read)).toBe(true)
		for (const read of unanswered) expect(repo_snapshot_logic.is_refused(read)).toBe(false)
		expect(
			repo_snapshot_logic.refused_keys(
				[SECRET_SCANNING],
				new Map([['', { kind: 'body', stdout: '<html>' } as const]]),
			),
		).toStrictEqual(new Set())
	})
})

describe('repo_snapshot_logic — the GraphQL read', () => {
	const sponsorships = repo_definition.SETTINGS.find(
		(setting) => setting.endpoint === repo_definition.GRAPHQL_ENDPOINT,
	)

	it('reads a GraphQL field from under data.repository', () => {
		const read = body({ data: { repository: { id: 'R_1', hasSponsorshipsEnabled: false } } })

		expect(sponsorships?.key).toBe('hasSponsorshipsEnabled')
		expect(sponsorships && repo_snapshot_logic.value_from(sponsorships, read)).toBe(false)
	})

	// The selection is the node id plus every GraphQL key; the repository goes in as variables.
	it('queries the node id and every GraphQL key for owner and name', () => {
		const request: unknown = JSON.parse(
			repo_snapshot_logic.graphql_read_body('someone/sample', repo_definition.SETTINGS),
		)

		expect(request).toStrictEqual({
			query: expect.stringContaining('{id hasSponsorshipsEnabled}'),
			variables: { owner: 'someone', name: 'sample' },
		})
	})
})

describe('repo_snapshot_logic.string_field', () => {
	it('reads a string field, and nothing from a failure or a non-string', () => {
		expect(repo_snapshot_logic.string_field(body({ visibility: 'public' }), 'visibility')).toBe(
			'public',
		)
		expect(repo_snapshot_logic.string_field(body({ visibility: 1 }), 'visibility')).toBeUndefined()
		expect(
			repo_snapshot_logic.string_field({ kind: 'failed', status: FORBIDDEN }, 'visibility'),
		).toBeUndefined()
	})
})

describe('repo_snapshot_logic rulesets', () => {
	it('parses the ruleset ids, and nothing from a malformed list', () => {
		expect(
			repo_snapshot_logic.parse_ruleset_ids(JSON.stringify([{ id: 1 }, { id: 2 }])),
		).toStrictEqual([1, 2])
		expect(repo_snapshot_logic.parse_ruleset_ids('{}')).toBeUndefined()
		expect(repo_snapshot_logic.parse_ruleset_ids(undefined)).toBeUndefined()
	})

	// An inherited organization ruleset cannot be written at `repos/{o}/{r}/rulesets/<id>`.
	it('keeps only the repository’s own rulesets', () => {
		const list = [
			{ id: 1, source_type: 'Repository' },
			{ id: 2, source_type: 'Organization' },
		]

		expect(repo_snapshot_logic.parse_ruleset_ids(JSON.stringify(list))).toStrictEqual([1])
	})

	it('parses one ruleset, and nothing from a body missing its rules', () => {
		expect(repo_snapshot_logic.parse_ruleset(JSON.stringify(RULESET_BODY))?.id).toBe(
			RULESET_BODY.id,
		)
		expect(repo_snapshot_logic.parse_ruleset(JSON.stringify({ id: 1 }))).toBeUndefined()
	})

	// A partial list would report a ruleset that exists as missing.
	it('leaves the whole list unreadable when one ruleset is', () => {
		const ruleset = repo_snapshot_logic.parse_ruleset(JSON.stringify(RULESET_BODY))

		expect(repo_snapshot_logic.all_rulesets([ruleset])).toHaveLength(1)
		expect(repo_snapshot_logic.all_rulesets([ruleset, undefined])).toBeUndefined()
	})
})
