import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { gh_failure } from '#scripts/gh/git-gh-failure'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { repo_definition } from './repo-definition'
import { repo_snapshot } from './repo-snapshot'
import { repo_write } from './repo-write'

// `josh repo:apply --apply` against a fake `gh` that answers like a private repository on the Free
// plan, as josh-audit answered: the repository PATCH ignores `allow_auto_merge` and refuses
// `security_and_analysis` with 422, code scanning and rulesets answer 403, private vulnerability
// reporting 404. Every plan-dependent item must reach the writes section — applied, skipped (plan)
// with its own reason, or failed — none may vanish.

vi.mock('#scripts/gh/git-gh-exec', () => ({
	git_gh_exec: { exec_gh_api_sync: vi.fn() },
}))

interface FakeRequest {
	path: string
	method?: string | undefined
	body?: string | undefined
}

type Writer = (current: Record<string, unknown>, body: Record<string, unknown>) => unknown

const REPO = 'joshuafolkken/josh-audit'
const ROOT = '/nonexistent-root'
const FORBIDDEN = 403
const NOT_FOUND = 404
const UNPROCESSABLE = 422
const BAD_GATEWAY = 502
const REPOSITORY = ''
const GRAPHQL = 'graphql'
const RULESETS = 'rulesets'
const AUTO_MERGE = 'allow_auto_merge'
const PLAN_MARK = '    ? '
const REPORTING = 'private-vulnerability-reporting'
const RULESET_REFUSAL =
	'Upgrade to GitHub Pro or make this repository public to enable this feature.'
const CODE_SCANNING_REFUSAL = 'Code scanning is not enabled for this repository.'
const SECRET_SCANNING_REFUSAL = 'Secret scanning is not available for this repository.'
const ANALYSIS_FIELD = 'security_and_analysis'
const WRITES_HEADER = 'Repository settings writes'
const PLAN_DEPENDENT_KEYS = [
	AUTO_MERGE,
	'hasSponsorshipsEnabled',
	'secret_scanning',
	'secret_scanning_push_protection',
	REPORTING,
	'code-scanning-default-setup',
	'code-scanning-query-suite',
	'approval_policy',
	'main: ruleset',
	'release-tags: ruleset',
	'production: ruleset',
]

function refusal(status: number, message: string): Error {
	const document = JSON.stringify({ message, status: String(status) })
	const cause = Object.assign(new Error('gh exited 1'), { stdout: document })

	return gh_failure.attach(new Error(`HTTP ${String(status)}`, { cause }), { status })
}

const REFUSALS: ReadonlyMap<string, Error> = new Map([
	[RULESETS, refusal(FORBIDDEN, RULESET_REFUSAL)],
	['code-scanning/default-setup', refusal(FORBIDDEN, CODE_SCANNING_REFUSAL)],
	[REPORTING, refusal(NOT_FOUND, 'Not Found')],
	['actions/permissions/fork-pr-contributor-approval', refusal(UNPROCESSABLE, 'Not here.')],
])

function desired_fields(): Record<string, unknown> {
	const fields = repo_definition.SETTINGS.filter((setting) => setting.endpoint === REPOSITORY)

	return Object.fromEntries(fields.map((setting) => [setting.key, setting.desired]))
}

// The repository as the fake holds it; a write changes only what the Free plan lets through.
function fake_state(): Map<string, Record<string, unknown>> {
	const repository = {
		...desired_fields(),
		visibility: 'private',
		default_branch: 'main',
		[AUTO_MERGE]: false,
		delete_branch_on_merge: false,
		allow_update_branch: false,
		[ANALYSIS_FIELD]: {},
	}

	return new Map<string, Record<string, unknown>>([
		[REPOSITORY, repository],
		[
			'actions/permissions/workflow',
			{ default_workflow_permissions: 'read', can_approve_pull_request_reviews: false },
		],
		['actions/permissions', { enabled: true, allowed_actions: 'all', sha_pinning_required: false }],
		['automated-security-fixes', { enabled: false }],
		['immutable-releases', { enabled: false }],
		[GRAPHQL, { data: { repository: { id: 'R_1', hasSponsorshipsEnabled: false } } }],
	])
}

function patch_repository(
	current: Record<string, unknown>,
	body: Record<string, unknown>,
): unknown {
	if (body[ANALYSIS_FIELD] !== undefined) throw refusal(UNPROCESSABLE, SECRET_SCANNING_REFUSAL)
	const kept = Object.entries(body).filter(([key]) => key !== AUTO_MERGE)

	return { ...current, ...Object.fromEntries(kept) }
}

const WRITERS: ReadonlyMap<string, Writer> = new Map<string, Writer>([
	[REPOSITORY, patch_repository],
	['vulnerability-alerts', () => ({})],
	[GRAPHQL, () => ({ data: { repository: { id: 'R_1', hasSponsorshipsEnabled: true } } })],
])

function merge_body(current: Record<string, unknown>, body: Record<string, unknown>): unknown {
	return { ...current, enabled: true, ...body }
}

function write(
	state: Map<string, Record<string, unknown>>,
	endpoint: string,
	body: string,
): string {
	const writer = WRITERS.get(endpoint) ?? merge_body
	const parsed = JSON.parse(body === '' ? '{}' : body) as Record<string, unknown>

	state.set(endpoint, writer(state.get(endpoint) ?? {}, parsed) as Record<string, unknown>)

	return ''
}

function endpoint_of(path: string): string {
	if (path === GRAPHQL) return path

	return path.slice(`repos/${REPO}`.length).replace(/^\//u, '')
}

function is_write(request: FakeRequest): boolean {
	return request.method !== undefined || request.body?.includes('mutation') === true
}

function refusal_for(endpoint: string): Error | undefined {
	return REFUSALS.get(endpoint.startsWith(RULESETS) ? RULESETS : endpoint)
}

function answer(state: Map<string, Record<string, unknown>>, request: FakeRequest): string {
	const endpoint = endpoint_of(request.path)
	const refused = refusal_for(endpoint)
	if (refused !== undefined) throw refused
	if (is_write(request)) return write(state, endpoint, request.body ?? '')
	const body = state.get(endpoint)
	if (body === undefined) throw refusal(NOT_FOUND, 'Not Found')

	return JSON.stringify(body)
}

function printed(): Array<string> {
	return vi.mocked(console.info).mock.calls.flat().map(String).join('\n').split('\n')
}

function split_report(): { dry_run: Array<string>; writes: Array<string> } {
	const lines = printed()
	const at = lines.findIndex((line) => line.includes(WRITES_HEADER))

	return { dry_run: lines.slice(0, at), writes: lines.slice(at) }
}

function key_pattern(key: string): RegExp {
	return new RegExp(`[(, ]${key}[,)]`, 'u')
}

beforeEach(() => {
	vi.resetAllMocks()
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
	vi.spyOn(repo_snapshot, 'detect_prerequisites').mockReturnValue(
		new Set(['auto-merge-workflow', 'production-workflow']),
	)
	const state = fake_state()

	vi.mocked(git_gh_exec.exec_gh_api_sync).mockImplementation((request) => answer(state, request))
})

describe('repo_write.apply — a private repository on the Free plan', () => {
	it('lists every plan-dependent item as plan-dependent in the dry run, none skipped', () => {
		repo_write.apply(REPO, ROOT, 'additive')
		const { dry_run } = split_report()
		const listed = dry_run.filter((line) => line.startsWith(PLAN_MARK))

		expect(listed.map((line) => line.slice(PLAN_MARK.length).split(': ', 1)[0])).toStrictEqual(
			PLAN_DEPENDENT_KEYS.map((key) => key.split(': ', 1)[0]),
		)
		expect(dry_run.find((line) => line.includes(`(${REPO}):`))).toContain(
			`${String(PLAN_DEPENDENT_KEYS.length)} plan-dependent`,
		)
		expect(dry_run.join('\n')).not.toContain('needs a public repository')
	})

	it('reports every plan-dependent item in the writes section', () => {
		repo_write.apply(REPO, ROOT, 'additive')
		const section = split_report().writes.join('\n')

		for (const key of PLAN_DEPENDENT_KEYS) expect(section).toMatch(key_pattern(key))
	})

	it('names GitHub refusal or the unchanged read-back as the reason', () => {
		repo_write.apply(REPO, ROOT, 'additive')
		const section = split_report().writes.join('\n')

		expect(section).toContain(`(main: ruleset) — HTTP 403 — ${RULESET_REFUSAL}`)
		expect(section).toContain(
			`(code-scanning-default-setup, code-scanning-query-suite) — HTTP 403 — ${CODE_SCANNING_REFUSAL}`,
		)
		expect(section).toContain(`(${AUTO_MERGE}) — accepted but read back unchanged`)
		expect(section).toContain(`(secret_scanning) — HTTP 422 — ${SECRET_SCANNING_REFUSAL}`)
		expect(section).toContain(
			`(secret_scanning_push_protection) — HTTP 422 — ${SECRET_SCANNING_REFUSAL}`,
		)
		expect(section).toContain('applied: POST repository (GraphQL) (hasSponsorshipsEnabled)')
	})
})

describe('repo_write.apply — a plan-dependent write answered 404', () => {
	it('skips a plan-dependent write GitHub answers 404 and passes the run', () => {
		const exit_code = repo_write.apply(REPO, ROOT, 'additive')
		const section = split_report().writes.join('\n')

		expect(section).toContain(`skipped (plan): PUT ${REPORTING} (${REPORTING}) — HTTP 404`)
		expect(section).not.toContain('failed:')
		expect(exit_code).toBe(0)
	})
})

// A timeout or a 5xx is not GitHub's answer about the plan: the list may hold the rulesets already.
function answer_list_failing(
	state: Map<string, Record<string, unknown>>,
	request: FakeRequest,
): string {
	if (request.path === `repos/${REPO}/${RULESETS}` && !is_write(request)) {
		throw refusal(BAD_GATEWAY, 'Bad Gateway')
	}

	return answer(state, request)
}

describe('repo_write.apply — a ruleset list read that failed', () => {
	it('creates no ruleset and fails the run when the list answers 5xx', () => {
		const state = fake_state()

		vi.mocked(git_gh_exec.exec_gh_api_sync).mockImplementation((request) =>
			answer_list_failing(state, request),
		)
		const exit_code = repo_write.apply(REPO, ROOT, 'additive')
		const posted = vi
			.mocked(git_gh_exec.exec_gh_api_sync)
			.mock.calls.filter(
				([request]) => request.method === 'POST' && request.path.endsWith(RULESETS),
			)

		expect(posted).toStrictEqual([])
		expect(exit_code).toBe(1)
	})
})
