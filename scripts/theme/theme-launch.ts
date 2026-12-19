import { existsSync } from 'node:fs'
import path from 'node:path'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { git_spawn_sync } from '#scripts/git/git-spawn-sync'
import { npm_publish_files } from '#scripts/init/npm-publish-files'
import { start_exec } from '#scripts/init/start-exec'
import { working_tree } from '#scripts/init/working-tree'
import { cli_entry } from '#scripts/lib/cli-entry'
import { json_value } from '#scripts/lib/json-value'
import { package_manifest } from '#scripts/lib/package-manifest'
import { package_with_version_schema } from '#scripts/lib/schemas'
import { repo_setting } from '#scripts/repo/repo-setting'
import { npm_registry } from '#scripts/version/npm-registry'
import { execaSync } from 'execa'
import { z } from 'zod'
import { theme_launch_plan, type LaunchState } from './theme-launch-plan'
import { theme_launch_steps } from './theme-launch-steps'

// `josh theme:launch`: everything between a theme add-on that builds and tests on its own and a
// package npm publishes from GitHub Actions, in one command run from the add-on's root. What is left
// for the person is the browser approvals the run opens (npm login, the publish's 2FA).

const COMMAND = 'josh theme:launch'
const ARGV_OFFSET = 2
const DRY_RUN = '--dry-run'
const MAIN = 'main'
// `gh` resolves the placeholders from the repository it runs in, the add-on root.
const MAIN_RULES_PATH = 'repos/{owner}/{repo}/rules/branches/main'

const manifest_schema = z.looseObject({
	name: z.string(),
	devDependencies: z.record(z.string(), z.string()).optional(),
	repository: z.looseObject({ url: z.string() }).optional(),
})

type Manifest = z.infer<typeof manifest_schema>

interface LaunchTarget {
	manifest: Manifest
	theme: string
}

// pnpm's own login, the one `pnpm publish` uses; npm keeps another (`theme-launch-steps.ts` → `trust`).
function is_pnpm_logged_in(root: string): boolean {
	return execaSync('pnpm', ['whoami'], { cwd: root, reject: false }).exitCode === 0
}

// Any pull request merged into main's own line, the thing `josh release` counts
// (`theme-launch-plan.ts` → `needs_release`).
function has_main_merge(root: string): boolean {
	const count = start_exec.git_read(
		['rev-list', '--count', '--merges', '--first-parent', MAIN],
		root,
	)

	return Number(count) > 0
}

function has_unmerged_wip(theme: string, root: string): boolean {
	const branch = `wip/${theme}`

	if (
		!start_exec.git_succeeds(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], root)
	) {
		return false
	}

	return !start_exec.git_succeeds(['merge-base', '--is-ancestor', branch, MAIN], root)
}

// Whether a ruleset now asks main for a pull request — the one `settings` creates. The rules that
// apply to the branch answer it whatever ruleset carries them; an unreadable answer reads as not
// protected, and the push then reports the refusal itself.
function is_main_protected(root: string, has_origin: boolean): boolean {
	if (!has_origin) return false
	const stdout = git_gh_exec.read_gh_api_sync({
		path: MAIN_RULES_PATH,
		cwd: root,
		timeout_ms: repo_setting.GH_TIMEOUT_MS,
	})

	return theme_launch_plan.has_pull_request_rule(json_value.parse_or_undefined(stdout ?? ''))
}

function kit_installed(root: string): string | undefined {
	const directory = path.join(root, 'node_modules', theme_launch_steps.KIT_PACKAGE)

	return package_manifest.read_manifest_if_valid(directory, package_with_version_schema)?.version
}

function kit_state(
	manifest: Manifest,
	root: string,
): Pick<LaunchState, 'kit_installed' | 'kit_latest' | 'kit_spec'> {
	return {
		kit_spec: manifest.devDependencies?.[theme_launch_steps.KIT_PACKAGE],
		kit_installed: kit_installed(root),
		kit_latest: npm_registry.read_latest(theme_launch_steps.KIT_PACKAGE, 'throw_unless_absent'),
	}
}

function publish_state(name: string): Pick<LaunchState, 'is_published' | 'release_count'> {
	// A failed registry read stops the launch: taken for "not published", it would plan the publish
	// again for a package npm already carries. Only the registry's own 404 reads as not published.
	const release_times = npm_registry.read_release_times(name, 'throw_unless_absent')
	const count = theme_launch_plan.release_count(release_times)

	return {
		release_count: count,
		is_published: count > 0,
	}
}

function read_state(manifest: Manifest, theme: string, root: string): LaunchState {
	const has_origin = git_spawn_sync.origin_url(root) !== undefined

	return {
		theme,
		package_name: manifest.name,
		dirty_refusal: working_tree.dirty_tree_refusal(root, COMMAND),
		is_gh_signed_in: start_exec.is_gh_signed_in(root),
		...kit_state(manifest, root),
		has_unmerged_wip: has_unmerged_wip(theme, root),
		is_logged_in: is_pnpm_logged_in(root),
		has_origin,
		has_publish_workflow: existsSync(path.join(root, npm_publish_files.PUBLISH_WORKFLOW)),
		has_main_merge: has_main_merge(root),
		is_main_protected: is_main_protected(root, has_origin),
		...publish_state(manifest.name),
	}
}

function fail(message: string): number {
	console.error(message)

	return 1
}

async function launch(
	manifest: Manifest,
	theme: string,
	root: string,
	is_dry_run: boolean,
): Promise<number> {
	const state = read_state(manifest, theme, root)
	const reason = theme_launch_plan.refusal(state)

	if (reason !== undefined) return fail(reason)
	const steps = theme_launch_plan.plan(state)

	console.info(theme_launch_plan.plan_summary(steps))
	if (is_dry_run) return 0
	const slug = theme_launch_plan.repository_slug(manifest.repository?.url)

	await theme_launch_steps.run_steps(steps, { root, state, slug })

	return 0
}

// The add-on's manifest and theme, or nothing anywhere else.
function target(manifest: Manifest | undefined): LaunchTarget | undefined {
	if (manifest === undefined) return undefined
	const theme = theme_launch_plan.theme_of(manifest.name)

	return theme === undefined ? undefined : { manifest, theme }
}

async function attempt(action: () => Promise<number>): Promise<number> {
	try {
		return await action()
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error))
	}
}

async function main(
	argv: ReadonlyArray<string> = process.argv.slice(ARGV_OFFSET),
	root: string = process.cwd(),
): Promise<number> {
	const manifest = package_manifest.read_manifest_if_valid(root, manifest_schema)
	const found = target(manifest)

	if (found === undefined) return fail(String(theme_launch_plan.theme_refusal(manifest?.name)))

	return await attempt(
		async () => await launch(found.manifest, found.theme, root, argv.includes(DRY_RUN)),
	)
}

async function run(): Promise<void> {
	process.exitCode = await main()
}

const theme_launch = { main }

if (cli_entry.is_main(import.meta.url)) await run()

export { theme_launch }
