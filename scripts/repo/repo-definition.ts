// The GitHub repository settings kit holds every repository it manages to — the single source
// `josh repo:apply` compares a repository against, and `josh doctor` / `init` / `sync` report from.
// kit itself is the first target. Repository-specific fields (description, homepage, topics, the
// default branch, visibility, template status) are deliberately absent: they are each repository's
// own choice, not a policy. The Actions OIDC subject format (`actions/oidc/customization/sub`) is
// left out on purpose: external trust policies are keyed to it, so changing it breaks them.
//
// Each item carries whether GitHub may refuse it on a private repository (`needs`). The plan is not
// readable (`gh api user` answers `plan: null`), so a private repository's `public-or-paid` items are
// never skipped up front: the write itself decides, and its answer or read-back is what is reported.
type Needs = 'any' | 'public-or-paid'

// A local artifact an item only makes sense beside: allowing auto-merge without the auto-merge
// workflow, or protecting a `production` branch nothing deploys from, would be policy for nothing.
type Prerequisite = 'auto-merge-workflow' | 'production-workflow'

type SettingArea = 'repository' | 'security-analysis' | 'security-toggle' | 'actions' | 'releases'
type SettingValue = boolean | string

// One readable setting. `endpoint` is the path under `repos/{owner}/{repo}` (`''` is the repository
// itself, which is also the one `PATCH` a later phase sends `repository` fields in; `graphql` is
// the GraphQL API, for a field REST does not expose). `field` is a
// dotted path into the response body; `undefined` marks an endpoint that answers by status alone
// (204 on, 404 off). Status words (`enabled`, `configured`, …) read as booleans.
interface SettingDefinition {
	key: string
	area: SettingArea
	endpoint: string
	field: string | undefined
	desired: SettingValue
	needs: Needs
	requires?: Prerequisite
}

interface RulesetRule {
	type: string
	parameters?: Record<string, unknown>
}

// The REST body a ruleset is created with, unchanged — no translation layer between this and
// `POST repos/{owner}/{repo}/rulesets`.
interface RulesetBody {
	name: string
	target: 'branch' | 'tag'
	enforcement: 'active'
	conditions: { ref_name: { include: ReadonlyArray<string>; exclude: ReadonlyArray<string> } }
	bypass_actors: ReadonlyArray<unknown>
	rules: ReadonlyArray<RulesetRule>
}

interface RulesetDefinition {
	body: RulesetBody
	needs: Needs
	requires?: Prerequisite
}

const REPOSITORY_ENDPOINT = ''
// Not a path under `repos/{owner}/{repo}`: the GraphQL API, whose answer nests the repository here.
const GRAPHQL_ENDPOINT = 'graphql'
const GRAPHQL_REPOSITORY_PATH = 'data.repository'
const ACTIONS_ENDPOINT = 'actions/permissions'
const WORKFLOW_PERMISSIONS_ENDPOINT = 'actions/permissions/workflow'
const FORK_APPROVAL_ENDPOINT = 'actions/permissions/fork-pr-contributor-approval'
const CODE_SCANNING_ENDPOINT = 'code-scanning/default-setup'
const ENABLED_FIELD = 'enabled'
const PUBLIC_OR_PAID: Needs = 'public-or-paid'
const SECURITY_TOGGLE_AREA: SettingArea = 'security-toggle'
const IMMUTABLE_RELEASES_ENDPOINT = 'immutable-releases'
// The endpoints that answer 204 / 404 with no body rather than an `enabled` field.
const VULNERABILITY_ALERTS_ENDPOINT = 'vulnerability-alerts'
const STATUS_ONLY_ENDPOINTS: ReadonlySet<string> = new Set([VULNERABILITY_ALERTS_ENDPOINT])
// GitHub Actions' app id: the `integration_id` that pins a required check to the Actions app, as
// kit's own `main` ruleset already carries.
const GITHUB_ACTIONS_APP_ID = 15_368
const DEFAULT_BRANCH_REF = '~DEFAULT_BRANCH'

function repository_field(
	key: string,
	desired: SettingValue,
	needs: Needs = 'any',
): SettingDefinition {
	return { key, area: 'repository', endpoint: REPOSITORY_ENDPOINT, field: key, desired, needs }
}

const REPO_FIELDS: ReadonlyArray<SettingDefinition> = [
	repository_field('allow_merge_commit', true),
	repository_field('allow_squash_merge', false),
	repository_field('allow_rebase_merge', false),
	{
		...repository_field('allow_auto_merge', true, PUBLIC_OR_PAID),
		requires: 'auto-merge-workflow',
	},
	repository_field('delete_branch_on_merge', true),
	repository_field('allow_update_branch', true),
	repository_field('merge_commit_title', 'MERGE_MESSAGE'),
	repository_field('merge_commit_message', 'PR_TITLE'),
	repository_field('has_issues', true),
	repository_field('has_wiki', false),
	repository_field('has_projects', false),
	repository_field('has_discussions', false),
	repository_field('web_commit_signoff_required', false),
]

// A repository field REST does not expose, read and written through GraphQL (`Repository` /
// `updateRepository`). The key is the GraphQL field name, so the query selection and the mutation
// input are both built from the keys.
function graphql_field(key: string, desired: SettingValue, needs: Needs): SettingDefinition {
	const field = `${GRAPHQL_REPOSITORY_PATH}.${key}`

	return { key, area: 'repository', endpoint: GRAPHQL_ENDPOINT, field, desired, needs }
}

// The funding link itself comes from the owner's `.github` repository (`FUNDING.yml`); the toggle is
// what shows it.
const GRAPHQL_FIELDS: ReadonlyArray<SettingDefinition> = [
	graphql_field('hasSponsorshipsEnabled', true, PUBLIC_OR_PAID),
]

function security_analysis(key: string): SettingDefinition {
	return {
		key,
		area: 'security-analysis',
		endpoint: REPOSITORY_ENDPOINT,
		field: `security_and_analysis.${key}.status`,
		desired: true,
		needs: PUBLIC_OR_PAID,
	}
}

// Non-provider patterns and validity checks are left out on purpose: both are paid features.
const SECURITY_ANALYSIS: ReadonlyArray<SettingDefinition> = [
	security_analysis('secret_scanning'),
	security_analysis('secret_scanning_push_protection'),
]

function security_toggle(endpoint: string, needs: Needs): SettingDefinition {
	const field = STATUS_ONLY_ENDPOINTS.has(endpoint) ? undefined : ENABLED_FIELD

	return { key: endpoint, area: SECURITY_TOGGLE_AREA, endpoint, field, desired: true, needs }
}

// The Dependabot pair, in the order a write must send them: GitHub answers the
// automated-security-fixes PUT on a repository whose vulnerability alerts are off (a new one) with
// HTTP 422 "Vulnerability alerts must be enabled to configure automated security fixes", so the
// alerts go first.
const DEPENDABOT_ENDPOINTS: ReadonlyArray<string> = [
	VULNERABILITY_ALERTS_ENDPOINT,
	'automated-security-fixes',
]

function code_scanning(key: string, field: string, desired: SettingValue): SettingDefinition {
	return {
		key,
		area: SECURITY_TOGGLE_AREA,
		endpoint: CODE_SCANNING_ENDPOINT,
		field,
		desired,
		needs: PUBLIC_OR_PAID,
	}
}

// Order matters: a later phase writes them in this order. Code scanning's languages are never sent —
// default setup detects them.
const TOGGLES: ReadonlyArray<SettingDefinition> = [
	...DEPENDABOT_ENDPOINTS.map((endpoint) => security_toggle(endpoint, 'any')),
	security_toggle('private-vulnerability-reporting', PUBLIC_OR_PAID),
	code_scanning('code-scanning-default-setup', 'state', true),
	code_scanning('code-scanning-query-suite', 'query_suite', 'default'),
]

function actions_setting(
	key: string,
	endpoint: string,
	desired: SettingValue,
	needs: Needs = 'any',
): SettingDefinition {
	return { key, area: 'actions', endpoint, field: key, desired, needs }
}

// The fork pull request approval policy has its own endpoint for private repositories, so on a
// private repository this one is left to the write to decide.
const ACTIONS: ReadonlyArray<SettingDefinition> = [
	actions_setting('default_workflow_permissions', WORKFLOW_PERMISSIONS_ENDPOINT, 'read'),
	actions_setting('can_approve_pull_request_reviews', WORKFLOW_PERMISSIONS_ENDPOINT, false),
	actions_setting('sha_pinning_required', ACTIONS_ENDPOINT, true),
	actions_setting(
		'approval_policy',
		FORK_APPROVAL_ENDPOINT,
		'all_external_contributors',
		PUBLIC_OR_PAID,
	),
]

const RELEASES: ReadonlyArray<SettingDefinition> = [
	{
		key: IMMUTABLE_RELEASES_ENDPOINT,
		area: 'releases',
		endpoint: IMMUTABLE_RELEASES_ENDPOINT,
		field: ENABLED_FIELD,
		desired: true,
		needs: 'any',
	},
]

// Every non-ruleset setting, in write order.
const SETTINGS: ReadonlyArray<SettingDefinition> = [
	...REPO_FIELDS,
	...GRAPHQL_FIELDS,
	...SECURITY_ANALYSIS,
	...TOGGLES,
	...ACTIONS,
	...RELEASES,
]

const PROTECTION_RULES: ReadonlyArray<RulesetRule> = [
	{ type: 'deletion' },
	{ type: 'non_fast_forward' },
]

function protection_ruleset(
	name: string,
	target: 'branch' | 'tag',
	reference: string,
): RulesetBody {
	return {
		name,
		target,
		enforcement: 'active',
		conditions: { ref_name: { include: [reference], exclude: [] } },
		bypass_actors: [],
		rules: PROTECTION_RULES,
	}
}

const PULL_REQUEST_RULE: RulesetRule = {
	type: 'pull_request',
	parameters: {
		required_approving_review_count: 0,
		allowed_merge_methods: ['merge'],
		require_extra_approval_for_unattributed_changes: true,
		dismiss_stale_reviews_on_push: false,
		require_code_owner_review: false,
		require_last_push_approval: false,
		required_review_thread_resolution: false,
	},
}

function status_checks_rule(checks: ReadonlyArray<string>): RulesetRule {
	return {
		type: 'required_status_checks',
		parameters: {
			strict_required_status_checks_policy: false,
			do_not_enforce_on_create: false,
			required_status_checks: checks.map((context) => ({
				context,
				integration_id: GITHUB_ACTIONS_APP_ID,
			})),
		},
	}
}

// `checks` are the ones the repository's distributed workflows report (`ruleset_check.expected_in`);
// with none, the `main` ruleset carries no required-checks rule rather than an empty one.
function main_ruleset(checks: ReadonlyArray<string>): RulesetBody {
	const status_rules = checks.length === 0 ? [] : [status_checks_rule(checks)]

	return {
		...protection_ruleset('main', 'branch', DEFAULT_BRANCH_REF),
		rules: [...PROTECTION_RULES, PULL_REQUEST_RULE, ...status_rules],
	}
}

// `release-tags` has no creation rule on purpose: `auto-tag.yml` pushes the tags it protects.
function ruleset_definitions(checks: ReadonlyArray<string>): ReadonlyArray<RulesetDefinition> {
	return [
		{ body: main_ruleset(checks), needs: PUBLIC_OR_PAID },
		{ body: protection_ruleset('release-tags', 'tag', 'refs/tags/v*'), needs: PUBLIC_OR_PAID },
		{
			body: protection_ruleset('production', 'branch', 'refs/heads/production'),
			needs: PUBLIC_OR_PAID,
			requires: 'production-workflow',
		},
	]
}

const repo_definition = {
	GITHUB_ACTIONS_APP_ID,
	GRAPHQL_ENDPOINT,
	GRAPHQL_REPOSITORY_PATH,
	TOGGLES,
	SETTINGS,
	ruleset_definitions,
}

export type {
	Needs,
	Prerequisite,
	RulesetBody,
	RulesetDefinition,
	RulesetRule,
	SettingArea,
	SettingDefinition,
	SettingValue,
}
export { repo_definition }
