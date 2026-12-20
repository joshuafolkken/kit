import semver from 'semver'
import { z } from 'zod'
import { theme_kit_range } from './theme-kit-range'

// What `josh theme:launch` has left to do in a theme add-on repository, from what it read there. Every
// step is planned only while it is not done yet, so a run that stopped (a failed test, a declined
// browser approval) is resumed by running the command again.

type LaunchStep =
	| 'merge_wip'
	| 'kit_release'
	| 'login'
	| 'repository'
	| 'push'
	| 'labels'
	| 'publish'
	| 'sync'
	| 'settings'
	| 'trust'
	| 'release'

interface LaunchState {
	theme: string
	package_name: string
	dirty_refusal: string | undefined
	is_gh_signed_in: boolean
	kit_spec: string | undefined
	kit_installed: string | undefined
	kit_latest: string | undefined
	has_unmerged_wip: boolean
	is_logged_in: boolean
	is_published: boolean
	has_origin: boolean
	has_publish_workflow: boolean
	release_count: number
	has_main_merge: boolean
	is_main_protected: boolean
}

type Check = (state: LaunchState) => string | undefined

const THEME_PACKAGE = /(?:^|\/)josh-theme-([a-z0-9][a-z0-9-]*)$/u
const GITHUB_SLUG = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/u
const FILE_SPEC_PREFIX = 'file:'
// The hand publish is the first version; the first `josh release` through `publish.yml` makes the second.
const RELEASED_VERSION_COUNT = 2
const pull_request_rule_schema = z.looseObject({ type: z.literal('pull_request') })

const STEP_ORDER: ReadonlyArray<LaunchStep> = [
	'merge_wip',
	'kit_release',
	'login',
	'repository',
	'push',
	'labels',
	'publish',
	'sync',
	'settings',
	'trust',
	'release',
]

function is_file_spec(spec: string | undefined): boolean {
	return spec?.startsWith(FILE_SPEC_PREFIX) === true
}

// pnpm's login serves the hand publish only; the trust step logs npm in on its own.
function needs_login(state: LaunchState): boolean {
	return !state.is_logged_in && !state.is_published
}

// `josh release` counts the pull requests main merged since the version last changed, and every
// launch commit lands on main directly: with no merge on main it releases nothing and exits 0, so the
// step waits for the first merged pull request rather than running on every pass.
function needs_release(state: LaunchState): boolean {
	return state.release_count < RELEASED_VERSION_COUNT && state.has_main_merge
}

// npm shows a package's trusted publishers only past browser 2FA (`npm trust list` included, seen
// 2026-12-16), so no read during planning sees them. A release through `publish.yml`, which publishes
// by OIDC alone, proves the trust is set; before it the trust step runs, and npm's 409 for a
// configuration already there counts as done (`theme-launch-steps.ts` → `trust`).
function needs_trust(state: LaunchState): boolean {
	return state.release_count < RELEASED_VERSION_COUNT
}

// `push`, `labels` and `settings` are idempotent writes whose state costs the same request to read, so
// they run on every pass.
const NEEDS: Readonly<Record<LaunchStep, (state: LaunchState) => boolean>> = {
	merge_wip: (state) => state.has_unmerged_wip,
	kit_release: (state) => is_file_spec(state.kit_spec),
	login: needs_login,
	repository: (state) => !state.has_origin,
	push: () => true,
	labels: () => true,
	publish: (state) => !state.is_published,
	sync: (state) => !state.has_publish_workflow,
	settings: () => true,
	trust: needs_trust,
	release: needs_release,
}

const STEP_LABELS: Readonly<Record<LaunchStep, string>> = {
	merge_wip: 'Fast-forward main to wip/<name>',
	kit_release: 'Point kit at its registry release, build, test and commit',
	login: 'Log pnpm in to npm (browser)',
	repository: 'Create the public GitHub repository',
	push: 'Push main',
	labels: 'Add the workflow and release-classification labels the repository is missing',
	publish: 'Publish the first version by hand (browser 2FA)',
	sync: 'josh sync for publish.yml, commit and push to main',
	settings: 'Apply the repository settings kit defines, additively (josh repo:apply --apply)',
	trust: 'Set the npm Trusted Publisher (publish.yml), logging npm in first when it is not',
	release: 'josh release, the first publish through publish.yml',
}

// The theme value of a `josh-theme-<name>` package, scoped or not.
function theme_of(package_name: string): string | undefined {
	return THEME_PACKAGE.exec(package_name)?.[1]
}

// `<owner>/<repo>` of a GitHub `repository.url`, which npm's trusted publishing matches exactly.
function repository_slug(url: string | undefined): string | undefined {
	return url === undefined ? undefined : GITHUB_SLUG.exec(url)?.[1]
}

// The registry carries a kit newer than the pack installed from `.kit/`: theme export C's release.
function is_kit_released(installed: string | undefined, latest: string | undefined): boolean {
	if (installed === undefined || latest === undefined) return false

	return semver.gt(latest, installed)
}

function kit_target(latest: string): string {
	return theme_kit_range.kit_range(latest)
}

function release_count(times: Readonly<Record<string, string>> | undefined): number {
	return Object.keys(times ?? {}).filter((key) => semver.valid(key) === key).length
}

// Asked before the rest of the state is read: that reading reaches npm and GitHub.
function theme_refusal(package_name: string | undefined): string | undefined {
	if (package_name !== undefined && theme_of(package_name) !== undefined) return undefined

	return `josh theme:launch runs in a theme add-on repository (a package named josh-theme-<name>); ${String(package_name)} is not one.`
}

function gh_refusal(state: LaunchState): string | undefined {
	if (state.is_gh_signed_in) return undefined

	return 'GitHub CLI is not signed in. Run gh auth login, then josh theme:launch again.'
}

function kit_refusal(state: LaunchState): string | undefined {
	if (!is_file_spec(state.kit_spec) || is_kit_released(state.kit_installed, state.kit_latest)) {
		return undefined
	}

	return `kit is still installed from ${String(state.kit_spec)} (${String(state.kit_installed)}) and the registry has no newer release (latest ${String(state.kit_latest)}). Release kit first (theme export C), then run josh theme:launch again.`
}

// `GET repos/{o}/{r}/rules/branches/main` lists the rules that apply to main; a `pull_request` rule
// among them refuses a direct push. Anything else, an unreadable answer included, is not that.
function has_pull_request_rule(rules: unknown): boolean {
	return (
		Array.isArray(rules) && rules.some((rule) => pull_request_rule_schema.safeParse(rule).success)
	)
}

// `merge_wip` and `kit_release` commit straight to main, which the `main` ruleset the `settings` step
// created refuses: on a rerun past it, that work lands through a pull request instead.
function protected_main_refusal(state: LaunchState): string | undefined {
	if (!state.is_main_protected) return undefined

	if (state.has_unmerged_wip) {
		return `main is protected by a ruleset now, so wip/${state.theme} cannot be fast-forwarded onto it. Open a pull request from wip/${state.theme}, merge it, then run josh theme:launch again.`
	}

	if (!is_file_spec(state.kit_spec)) return undefined

	return `main is protected by a ruleset now, so the kit release cannot be committed to it directly. Point kit at its registry release in a pull request, merge it, then run josh theme:launch again.`
}

const CHECKS: ReadonlyArray<Check> = [
	(state) => state.dirty_refusal,
	gh_refusal,
	kit_refusal,
	protected_main_refusal,
]

// The first reason not to start, before anything is written.
function refusal(state: LaunchState): string | undefined {
	return CHECKS.map((check) => check(state)).find((reason) => reason !== undefined)
}

function plan(state: LaunchState): ReadonlyArray<LaunchStep> {
	return STEP_ORDER.filter((step) => NEEDS[step](state))
}

function plan_summary(steps: ReadonlyArray<LaunchStep>): string {
	if (steps.length === 0) return 'josh theme:launch: nothing left to do.'
	const lines = steps.map((step, index) => `  ${String(index + 1)}. ${STEP_LABELS[step]}`)

	return ['josh theme:launch will:', ...lines].join('\n')
}

function progress_report(
	failed: LaunchStep,
	completed: ReadonlyArray<LaunchStep>,
	cause: string,
): string {
	const done =
		completed.length === 0 ? 'nothing' : completed.map((step) => STEP_LABELS[step]).join('; ')

	return `josh theme:launch stopped at: ${STEP_LABELS[failed]}\nCompleted: ${done}\nCause: ${cause}\nFix the cause, then run josh theme:launch again: it resumes at the first step not done.`
}

const theme_launch_plan = {
	STEP_LABELS,
	has_pull_request_rule,
	is_kit_released,
	kit_target,
	plan,
	plan_summary,
	progress_report,
	refusal,
	release_count,
	repository_slug,
	theme_of,
	theme_refusal,
}

export { theme_launch_plan }
export type { LaunchState, LaunchStep }
