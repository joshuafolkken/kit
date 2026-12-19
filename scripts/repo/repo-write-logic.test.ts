import { describe, expect, it } from 'vitest'
import { repo_definition, type RulesetDefinition, type SettingDefinition } from './repo-definition'
import {
	repo_diff_logic,
	type ApplyMode,
	type DiffEntry,
	type ExistingRuleset,
	type RepoSnapshot,
} from './repo-diff-logic'
import { repo_snapshot_logic } from './repo-snapshot-logic'
import { repo_write_logic, type WriteRequest } from './repo-write-logic'

const PUBLIC = 'public'
const PRIVATE = 'private'
const MAIN = 'main'
const CHECKS = 'Checks'
const LINT = 'Lint'
const DEPLOY = 'Deploy'
const MAIN_ID = 11
const ACTIONS_APP = repo_definition.GITHUB_ACTIONS_APP_ID
const ACTIONS_PERMISSIONS = 'actions/permissions'
const CODE_SCANNING = 'code-scanning/default-setup'
const IMMUTABLE_RELEASES = 'immutable-releases'
const REQUIRED_STATUS_CHECKS = 'required_status_checks'
const FORBIDDEN = 403
const NOT_FOUND = 404
const ALERTS = 'vulnerability-alerts'
const SECURITY_FIXES = 'automated-security-fixes'
const CONFLICT = 409
const UNPROCESSABLE = 422
const SERVER_ERROR = 500
const REPORTING = 'private-vulnerability-reporting'
const SPONSORSHIPS = 'hasSponsorshipsEnabled'
const SECRET_SCANNING = 'secret_scanning'
const DEFAULT_SETUP = 'code-scanning-default-setup'
const RULESETS = 'rulesets'
const MAIN_RULESET = 'main: ruleset'

function setting(key: string): SettingDefinition {
	const found = repo_definition.SETTINGS.find((definition) => definition.key === key)
	if (found === undefined) throw new Error(`${key} is defined`)

	return found
}

// Every setting at its desired value, then the overrides — a repository in sync but for them.
function values(overrides: Record<string, unknown>): Map<string, unknown> {
	const base = repo_definition.SETTINGS.map((definition): [string, unknown] => [
		definition.key,
		definition.desired,
	])

	return new Map([...base, ...Object.entries(overrides)])
}

function snapshot(overrides: Partial<RepoSnapshot> = {}): RepoSnapshot {
	return {
		visibility: PUBLIC,
		default_branch: MAIN,
		values: values({}),
		rulesets: [],
		...overrides,
	}
}

function main_definition(checks: ReadonlyArray<string>): RulesetDefinition {
	const [main] = repo_definition.ruleset_definitions(checks)
	if (main === undefined) throw new Error('the main ruleset is defined first')

	return main
}

function existing_main(checks: ReadonlyArray<string>): ExistingRuleset {
	const { body } = main_definition(checks)
	const { include, exclude } = body.conditions.ref_name

	return {
		id: MAIN_ID,
		name: MAIN,
		target: body.target,
		enforcement: body.enforcement,
		conditions: { ref_name: { include: [...include], exclude: [...exclude] } },
		bypass_actors: [],
		rules: body.rules.map((rule) => ({ ...rule })),
	}
}

function status_rule(contexts: ReadonlyArray<string>): unknown {
	return {
		type: REQUIRED_STATUS_CHECKS,
		parameters: expect.objectContaining({
			required_status_checks: contexts.map((context) => ({
				context,
				integration_id: ACTIONS_APP,
			})),
		}),
	}
}

interface PlanCase {
	snapshot: RepoSnapshot
	mode: ApplyMode
	settings?: ReadonlyArray<SettingDefinition>
	rulesets?: ReadonlyArray<RulesetDefinition>
}

// The diff is taken from the same snapshot, as `repo:apply` takes it.
function plan(input: PlanCase): Array<WriteRequest> {
	const settings = input.settings ?? repo_definition.SETTINGS
	const rulesets = input.rulesets ?? []
	const entries = repo_diff_logic.diff_repo({
		settings,
		rulesets,
		snapshot: input.snapshot,
		prerequisites: new Set(['auto-merge-workflow']),
	})

	return repo_write_logic.plan_writes({ ...input, settings, rulesets, entries })
}

function only(requests: ReadonlyArray<WriteRequest>): WriteRequest {
	const [request] = requests
	if (request === undefined || requests.length !== 1) throw new Error('exactly one request')

	return request
}

describe('repo_write_logic.plan_writes — repository settings', () => {
	// Idempotency: a repository already in sync is sent nothing.
	it('plans nothing for a repository in sync', () => {
		expect(plan({ snapshot: snapshot(), mode: 'enforce' })).toStrictEqual([])
	})

	it('sends only turn-ons in additive mode, open repository fields in one PATCH', () => {
		const drift = values({
			has_issues: false,
			has_projects: false,
			allow_squash_merge: true,
			merge_commit_title: 'PR_TITLE',
		})
		const request = only(plan({ snapshot: snapshot({ values: drift }), mode: 'additive' }))

		expect(request).toMatchObject({ method: 'PATCH', endpoint: '', plan_only: false })
		expect(request.body).toStrictEqual({ has_issues: true, has_projects: true })
	})

	// Each refusal then carries its own reason and holds back no other field.
	it('sends each plan-dependent repository field in its own PATCH', () => {
		const drift = values({ has_issues: false, allow_auto_merge: false, secret_scanning: false })
		const requests = plan({ snapshot: snapshot({ values: drift }), mode: 'additive' })

		expect(requests.map((request) => [request.body, request.plan_only])).toStrictEqual([
			[{ has_issues: true }, false],
			[{ allow_auto_merge: true }, true],
			[{ security_and_analysis: { secret_scanning: { status: 'enabled' } } }, true],
		])
		expect(requests.every((request) => request.fallback === undefined)).toBe(true)
	})

	// GitHub refuses turning every merge method off, so the turn-on and turn-off travel together.
	it('sends merge methods on and off in the same PATCH under --enforce', () => {
		const drift = values({ allow_merge_commit: false, allow_squash_merge: true })
		const request = only(plan({ snapshot: snapshot({ values: drift }), mode: 'enforce' }))

		expect(request.body).toStrictEqual({ allow_merge_commit: true, allow_squash_merge: false })
	})
})

describe('repo_write_logic.plan_writes — plan-dependent settings', () => {
	it('carries a mixed request open part as its fallback', () => {
		const settings = [
			setting('default_workflow_permissions'),
			{ ...setting('can_approve_pull_request_reviews'), needs: 'public-or-paid' as const },
		]
		const drift = values({
			default_workflow_permissions: 'write',
			can_approve_pull_request_reviews: true,
		})
		const request = only(plan({ snapshot: snapshot({ values: drift }), mode: 'enforce', settings }))

		expect(request.plan_only).toBe(false)
		expect(request.fallback).toMatchObject({ keys: ['default_workflow_permissions'] })
	})
})

describe('repo_write_logic.plan_writes — security toggles', () => {
	it('turns the security toggles on in order with PUT and no body', () => {
		const drift = values({
			[REPORTING]: false,
			[ALERTS]: false,
			[SECURITY_FIXES]: false,
		})
		const requests = plan({ snapshot: snapshot({ values: drift }), mode: 'additive' })

		expect(
			requests.map((request) => [request.method, request.endpoint, request.body]),
		).toStrictEqual([
			['PUT', ALERTS, undefined],
			['PUT', SECURITY_FIXES, undefined],
			['PUT', REPORTING, undefined],
		])
	})

	// A new repository: alerts off, so GitHub answers both reads with 404.
	it('plans both Dependabot PUTs, alerts first, when both reads answer 404', () => {
		const dependabot = [setting(ALERTS), setting(SECURITY_FIXES)]
		const not_found = { kind: 'failed' as const, status: NOT_FOUND }
		const reads = new Map(dependabot.map((definition) => [definition.endpoint, not_found]))
		const read = repo_snapshot_logic.values_of(dependabot, reads)
		const state = snapshot({ values: read })

		expect(
			plan({ snapshot: state, mode: 'additive', settings: dependabot }).map(
				(request) => request.endpoint,
			),
		).toStrictEqual([ALERTS, SECURITY_FIXES])
	})

	// A toggle defined off is turned off with DELETE — only `--enforce` gets there.
	it('turns a toggle off with DELETE under --enforce only', () => {
		const off: SettingDefinition = { ...setting(IMMUTABLE_RELEASES), desired: false }
		const state = snapshot({ values: new Map([[IMMUTABLE_RELEASES, true]]) })

		expect(plan({ snapshot: state, mode: 'additive', settings: [off] })).toStrictEqual([])
		expect(only(plan({ snapshot: state, mode: 'enforce', settings: [off] })).method).toBe('DELETE')
	})
})

describe('repo_write_logic.plan_writes — endpoint bodies', () => {
	it('sends default setup in GitHub words, asynchronously, with its 409 meaning', () => {
		const drift = values({ 'code-scanning-default-setup': false })
		const request = only(plan({ snapshot: snapshot({ values: drift }), mode: 'additive' }))

		expect(request).toMatchObject({ method: 'PATCH', endpoint: CODE_SCANNING, is_async: true })
		expect(request.body).toStrictEqual({ state: 'configured' })
		expect(request.on_conflict).toContain('CodeQL')
	})

	// The PUT replaces the whole document, so `enabled` and `allowed_actions` go back as read.
	it('keeps the actions permissions it does not set as read', () => {
		const bodies = new Map([[ACTIONS_PERMISSIONS, { enabled: true, allowed_actions: 'selected' }]])
		const drift = values({ sha_pinning_required: false })
		const request = only(plan({ snapshot: snapshot({ values: drift, bodies }), mode: 'additive' }))

		expect(request).toMatchObject({ method: 'PUT', endpoint: ACTIONS_PERMISSIONS })
		expect(request.body).toStrictEqual({
			enabled: true,
			allowed_actions: 'selected',
			sha_pinning_required: true,
		})
	})
})

describe('repo_write_logic.plan_writes — the GraphQL fields', () => {
	// Sponsorships has no REST field: one `updateRepository`, addressed by the id the read selected.
	it('sends updateRepository with the node id read and each key as its input field', () => {
		const graphql = repo_definition.GRAPHQL_ENDPOINT
		const bodies = new Map([[graphql, { data: { repository: { id: 'R_1' } } }]])
		const drift = values({ hasSponsorshipsEnabled: false })
		const request = only(plan({ snapshot: snapshot({ values: drift, bodies }), mode: 'additive' }))

		expect(request).toMatchObject({ method: 'POST', endpoint: graphql })
		expect(request.body).toStrictEqual({
			query: expect.stringContaining('updateRepository(input:$input)'),
			variables: { input: { repositoryId: 'R_1', hasSponsorshipsEnabled: true } },
		})
	})
})

describe('repo_write_logic.plan_writes — what is not sent', () => {
	// The plan is only known at the write, so a private repository's plan item is tried.
	it('tries a private repository plan-dependent turn-on', () => {
		const state = snapshot({ visibility: PRIVATE, values: values({ secret_scanning: false }) })

		expect(only(plan({ snapshot: state, mode: 'additive' })).plan_only).toBe(true)
	})

	it('sends nothing for an unreadable value', () => {
		const unread = values({})

		unread.delete('allow_merge_commit')

		expect(plan({ snapshot: snapshot({ values: unread }), mode: 'enforce' })).toStrictEqual([])
	})
})

describe('repo_write_logic.plan_writes — tried on a private repository', () => {
	// Nothing is skipped up front for what GitHub might refuse: the write tells.
	it('tries private vulnerability reporting and sponsorships on a private repository', () => {
		const drift = values({ [REPORTING]: false, [SPONSORSHIPS]: false })
		const state = snapshot({ visibility: PRIVATE, values: drift })
		const requests = plan({ snapshot: state, mode: 'additive' })

		expect(requests.map((request) => [request.keys, request.plan_only])).toStrictEqual([
			[[SPONSORSHIPS], true],
			[[REPORTING], true],
		])
	})

	// A Free private repository leaves `security_and_analysis` out and answers 403 elsewhere.
	it('tries a private repository plan item whose read was refused, rulesets included', () => {
		const unread = values({})
		const refused = new Set([SECRET_SCANNING, DEFAULT_SETUP])

		for (const key of refused) unread.delete(key)
		const state = snapshot({
			visibility: PRIVATE,
			values: unread,
			refused,
			rulesets: undefined,
			rulesets_refused: true,
		})
		const requests = plan({ snapshot: state, mode: 'additive', rulesets: [main_definition([])] })

		expect(
			requests.map((request) => [request.method, request.endpoint, request.keys]),
		).toStrictEqual([
			['PATCH', '', [SECRET_SCANNING]],
			['PATCH', CODE_SCANNING, [DEFAULT_SETUP]],
			['POST', RULESETS, [MAIN_RULESET]],
		])
	})
})

describe('repo_write_logic.plan_writes — a read that failed otherwise', () => {
	// A 5xx or a timeout may hide a ruleset or a query suite the repository holds: nothing is sent.
	it('sends nothing for a private repository plan item whose read failed otherwise', () => {
		const unread = values({})

		for (const key of [SECRET_SCANNING, DEFAULT_SETUP]) unread.delete(key)
		const state = snapshot({ visibility: PRIVATE, values: unread, rulesets: undefined })
		const requests = plan({ snapshot: state, mode: 'enforce', rulesets: [main_definition([])] })

		expect(requests).toStrictEqual([])
	})
})

describe('repo_write_logic.plan_writes — rulesets', () => {
	it('creates a missing ruleset from the definition body', () => {
		const definition = main_definition([CHECKS])
		const request = only(plan({ snapshot: snapshot(), mode: 'additive', rulesets: [definition] }))

		expect(request).toMatchObject({ method: 'POST', endpoint: RULESETS, plan_only: true })
		expect(request.body).toStrictEqual({ ...definition.body })
	})

	// `rules` is replaced wholesale: every rule and check is carried over as read.
	it('appends the missing rule and check additively, keeping the user check', () => {
		const existing = existing_main([CHECKS, DEPLOY])
		const trimmed = {
			...existing,
			rules: existing.rules.filter((rule) => rule.type !== 'deletion'),
		}
		const definition = main_definition([CHECKS, LINT])
		const state = snapshot({ rulesets: [trimmed] })
		const request = only(plan({ snapshot: state, mode: 'additive', rulesets: [definition] }))

		expect(request).toMatchObject({ method: 'PUT', endpoint: `rulesets/${String(MAIN_ID)}` })
		expect(request.body).toStrictEqual({
			rules: [
				...trimmed.rules.slice(0, -1),
				status_rule([CHECKS, DEPLOY, LINT]),
				{ type: 'deletion' },
			],
		})
	})

	it('leaves a header or bypass difference to --enforce', () => {
		const existing = { ...existing_main([CHECKS]), bypass_actors: [{ actor_id: 1 }] }
		const state = snapshot({ rulesets: [existing] })

		expect(
			plan({ snapshot: state, mode: 'additive', rulesets: [main_definition([CHECKS])] }),
		).toStrictEqual([])
	})
})

describe('repo_write_logic.plan_writes — rulesets under --enforce', () => {
	it('matches the definition, clears bypass actors, and keeps extra rules and checks', () => {
		const existing = existing_main([CHECKS, DEPLOY])
		const extra_rule = { type: 'creation' }
		const drifted = {
			...existing,
			enforcement: 'evaluate',
			bypass_actors: [{ actor_id: 1 }],
			rules: [...existing.rules, extra_rule],
		}
		const definition = main_definition([CHECKS])
		const state = snapshot({ rulesets: [drifted] })
		const request = only(plan({ snapshot: state, mode: 'enforce', rulesets: [definition] }))

		expect(request.body).toStrictEqual({
			target: 'branch',
			enforcement: 'active',
			conditions: definition.body.conditions,
			bypass_actors: [],
			rules: [...definition.body.rules.slice(0, -1), status_rule([CHECKS, DEPLOY]), extra_rule],
		})
	})

	it('never touches a ruleset outside the definition', () => {
		const other = { ...existing_main([]), id: MAIN_ID + 1, name: 'other', rules: [] }
		const state = snapshot({ rulesets: [existing_main([]), other] })

		expect(
			plan({ snapshot: state, mode: 'enforce', rulesets: [main_definition([])] }),
		).toStrictEqual([])
	})
})

const REQUEST: WriteRequest = {
	method: 'PATCH',
	endpoint: '',
	label: 'repository',
	body: { has_issues: true, allow_auto_merge: true },
	keys: ['has_issues', 'allow_auto_merge'],
	plan_only: false,
}
const FALLBACK: WriteRequest = { ...REQUEST, body: { has_issues: true }, keys: ['has_issues'] }
const PLAN_REQUEST: WriteRequest = { ...REQUEST, keys: [MAIN_RULESET], plan_only: true }

describe('repo_write_logic — answers', () => {
	it('reads an asynchronous acceptance as accepted', () => {
		expect(repo_write_logic.success_result({ ...REQUEST, is_async: true }).status).toBe('accepted')
	})

	it.each([
		[CONFLICT, { ...REQUEST, on_conflict: 'advanced setup' }, 'skipped'],
		[UNPROCESSABLE, PLAN_REQUEST, 'plan'],
		[FORBIDDEN, PLAN_REQUEST, 'plan'],
		[NOT_FOUND, PLAN_REQUEST, 'plan'],
		[FORBIDDEN, REQUEST, 'failed'],
		[NOT_FOUND, REQUEST, 'failed'],
		[SERVER_ERROR, PLAN_REQUEST, 'failed'],
		[undefined, PLAN_REQUEST, 'failed'],
	])('reads HTTP %s as the expected status (case %#)', (status, request, expected) => {
		expect(repo_write_logic.failure_result(request, status).status).toBe(expected)
	})
})

describe('repo_write_logic — refusal reasons', () => {
	it('names the refusal GitHub stated, else the plan note', () => {
		const said = 'Upgrade to GitHub Pro or make this repository public to enable this feature.'

		expect(repo_write_logic.failure_result(PLAN_REQUEST, FORBIDDEN, said).detail).toBe(
			`HTTP 403 — ${said}`,
		)
		expect(repo_write_logic.failure_result(PLAN_REQUEST, FORBIDDEN).detail).toBe(
			'HTTP 403 — not available on this plan',
		)
		expect(repo_write_logic.failure_result(REQUEST, SERVER_ERROR).detail).toBe('HTTP 500')
	})

	it('reads the refusal message from a REST error document or GraphQL errors', () => {
		expect(repo_write_logic.refusal_message('{"message":"Forbidden","status":"403"}')).toBe(
			'Forbidden',
		)
		expect(repo_write_logic.refusal_message('{"errors":[{"message":"Not allowed"}]}')).toBe(
			'Not allowed',
		)
		expect(
			repo_write_logic.refusal_message(
				'{"message":"Validation Failed","errors":[{"resource":"Ruleset","code":"invalid"}]}',
			),
		).toBe('Validation Failed')
		expect(repo_write_logic.refusal_message('<html>')).toBeUndefined()
		expect(repo_write_logic.refusal_message()).toBeUndefined()
	})
})

describe('repo_write_logic — a refused mixed request', () => {
	it('sends the open part again when the plan refuses a mixed request', () => {
		const mixed = { ...REQUEST, fallback: FALLBACK }

		expect(repo_write_logic.retry_of(mixed, UNPROCESSABLE)).toBe(FALLBACK)
		expect(repo_write_logic.retry_of(mixed, SERVER_ERROR)).toBeUndefined()
		expect(repo_write_logic.plan_remainder(mixed, FALLBACK, UNPROCESSABLE)).toMatchObject({
			keys: ['allow_auto_merge'],
			status: 'plan',
		})
	})
})

describe('repo_write_logic — read back', () => {
	const still_off: DiffEntry = {
		area: 'repository',
		key: 'allow_auto_merge',
		kind: 'turn-on',
		detail: 'false → true',
	}

	// Observed: a PATCH GitHub accepts on Free that leaves the value as it was.
	it('reports a key read back unchanged as skipped (plan), the rest applied', () => {
		const applied = repo_write_logic.success_result(REQUEST)
		const results = repo_write_logic.read_back([applied], [still_off], 'additive')

		expect(results.map((result) => [result.status, result.keys])).toStrictEqual([
			['applied', ['has_issues']],
			['plan', ['allow_auto_merge']],
		])
	})

	it('fails the run on a failed write or an unreadable read-back only', () => {
		const plan_result = repo_write_logic.failure_result(PLAN_REQUEST, UNPROCESSABLE)
		const failed = repo_write_logic.failure_result(REQUEST, SERVER_ERROR)
		const unreadable: DiffEntry = { ...still_off, kind: 'unreadable' }

		expect(repo_write_logic.has_write_failure([plan_result], [still_off])).toBe(false)
		expect(repo_write_logic.has_write_failure([failed], [])).toBe(true)
		expect(repo_write_logic.has_write_failure([], [unreadable])).toBe(true)
	})
})
