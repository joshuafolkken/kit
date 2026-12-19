import { existsSync } from 'node:fs'
import path from 'node:path'
import { doctor_io } from '#scripts/doctor/doctor-io'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { gh_failure } from '#scripts/gh/git-gh-failure'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import type { Prerequisite, SettingDefinition } from './repo-definition'
import type { ExistingRuleset, RepoSnapshot } from './repo-diff-logic'
import { repo_setting } from './repo-setting'
import { repo_snapshot_logic } from './repo-snapshot-logic'
import type { ApiRead } from './required-checks-logic'

// The reads behind `josh repo:apply`: GET only, each bounded, none throwing. A failed read keeps its
// HTTP status, since a 404 is `off` for a status-only endpoint and `unreadable` everywhere else.

const REPOSITORY_ENDPOINT = ''
const RULESETS_ENDPOINT = 'rulesets'
const PRODUCTION_WORKFLOW = '.github/workflows/production.yml'
const EMPTY_SNAPSHOT: RepoSnapshot = {
	visibility: undefined,
	default_branch: undefined,
	values: new Map(),
	rulesets: undefined,
}

function endpoint_path(repo: string, endpoint: string): string {
	return endpoint === REPOSITORY_ENDPOINT ? `repos/${repo}` : `repos/${repo}/${endpoint}`
}

function read_endpoint(repo: string, endpoint: string): ApiRead {
	try {
		const stdout = git_gh_exec.exec_gh_api_sync({
			path: endpoint_path(repo, endpoint),
			cwd: PROJECT_ROOT,
			timeout_ms: repo_setting.GH_TIMEOUT_MS,
		})

		return { kind: 'body', stdout }
	} catch (error) {
		return { kind: 'failed', status: gh_failure.failure_of(error)?.status }
	}
}

function body_of(read: ApiRead): string | undefined {
	return read.kind === 'body' ? read.stdout : undefined
}

// Each endpoint is read once, however many settings it answers.
function read_endpoints(
	repo: string,
	settings: ReadonlyArray<SettingDefinition>,
	repository: ApiRead,
): Map<string, ApiRead> {
	const reads = new Map<string, ApiRead>([[REPOSITORY_ENDPOINT, repository]])

	for (const setting of settings) {
		if (!reads.has(setting.endpoint)) {
			reads.set(setting.endpoint, read_endpoint(repo, setting.endpoint))
		}
	}

	return reads
}

function read_ruleset(repo: string, id: number): ExistingRuleset | undefined {
	const endpoint = `${RULESETS_ENDPOINT}/${String(id)}`

	return repo_snapshot_logic.parse_ruleset(body_of(read_endpoint(repo, endpoint)))
}

function read_rulesets(repo: string): ReadonlyArray<ExistingRuleset> | undefined {
	const list = body_of(read_endpoint(repo, RULESETS_ENDPOINT))
	const ids = repo_snapshot_logic.parse_ruleset_ids(list)
	if (ids === undefined) return undefined

	return repo_snapshot_logic.all_rulesets(ids.map((id) => read_ruleset(repo, id)))
}

// A repository that could not be resolved reads as nothing at all, so every item reports
// `unreadable` rather than vanishing from the report. The reads run one after another, so a status
// line on stderr marks the wait without touching the report on stdout.
function read_snapshot(
	repo: string | undefined,
	settings: ReadonlyArray<SettingDefinition>,
): RepoSnapshot {
	if (repo === undefined) return EMPTY_SNAPSHOT
	process.stderr.write(`Reading the repository settings of ${repo} …\n`)
	const repository = read_endpoint(repo, REPOSITORY_ENDPOINT)
	const reads = read_endpoints(repo, settings, repository)

	return {
		visibility: repo_snapshot_logic.string_field(repository, 'visibility'),
		default_branch: repo_snapshot_logic.string_field(repository, 'default_branch'),
		values: repo_snapshot_logic.values_of(settings, reads),
		rulesets: read_rulesets(repo),
		bodies: repo_snapshot_logic.bodies_of(reads),
	}
}

// The local artifacts gating items, decided from the checkout so the answer does not depend on `gh`.
function detect_prerequisites(root: string): ReadonlySet<Prerequisite> {
	const found: Array<Prerequisite> = []
	if (doctor_io.has_auto_merge_workflow(root, root)) found.push('auto-merge-workflow')
	if (existsSync(path.join(root, PRODUCTION_WORKFLOW))) found.push('production-workflow')

	return new Set(found)
}

const repo_snapshot = { endpoint_path, read_snapshot, detect_prerequisites }

export { repo_snapshot }
