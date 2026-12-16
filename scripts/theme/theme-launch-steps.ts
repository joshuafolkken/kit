import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { npm_publish_files } from '#scripts/init/npm-publish-files'
import { start_exec } from '#scripts/init/start-exec'
import { auto_merge_setting_logic } from '#scripts/repo/auto-merge-setting-logic'
import { repository_labels } from '#scripts/repo/repository-labels'
import { security_updates_logic } from '#scripts/security/security-updates-logic'
import { peer_floor_raise } from '#scripts/version/peer-floor-raise'
import { execaSync } from 'execa'
import { theme_launch_plan, type LaunchState, type LaunchStep } from './theme-launch-plan'

// The actions behind each `josh theme:launch` step. Each one runs in the add-on repository's root,
// its interactive commands (npm login, the publish's 2FA) on the person's own terminal.

interface LaunchContext {
	root: string
	state: LaunchState
	slug: string | undefined
}

type StepAction = (context: LaunchContext) => void

interface NpmResult {
	is_success: boolean
	stderr: string
}

const MAIN = 'main'
const KIT_PACKAGE = '@joshuafolkken/kit'
// `gh` resolves these placeholders from the repository it runs in, the add-on root.
const GH_REPOSITORY = '{owner}/{repo}'
const WORKFLOW_FILE = path.basename(npm_publish_files.PUBLISH_WORKFLOW)
// npm's 2FA prompt (npm `lib/utils/auth.js`) runs only while its stdin and stdout are a terminal, so
// an interactive run keeps those and tees stderr, where npm prints its error code.
const INTERACTIVE_STDIO = ['inherit', 'inherit', ['pipe', 'inherit']] as const
// The registry's answer when the package already carries a trusted publisher npm would match: the
// one the npmjs.com form or an earlier run set (seen 2026-12-16).
const ALREADY_TRUSTED = /\bcode E409\b/u

function git(args: ReadonlyArray<string>, root: string): void {
	start_exec.git_run(args, root)
}

function pnpm(args: ReadonlyArray<string>, root: string): void {
	start_exec.run_local('pnpm', args, root)
}

// Lands a commit on main the way the person approved: straight to main, no pull request. The commit
// is made on a detached HEAD at main's tip and main is fast-forwarded to it, because the `full`
// profile's pre-commit hook (`prevent-main-commit`) refuses a commit on main itself; every other
// commit hook still runs, and none is skipped.
function commit_to_main(root: string, message: string): void {
	git(['switch', '--detach'], root)
	git(['add', '--all'], root)
	git(['commit', '--message', message], root)
	const head = start_exec.git_read(['rev-parse', 'HEAD'], root)

	if (head === undefined) throw new Error('git rev-parse HEAD gave no commit')
	git(['switch', MAIN], root)
	git(['merge', '--ff-only', head], root)
}

function merge_wip({ root, state }: LaunchContext): void {
	git(['merge', '--ff-only', `wip/${state.theme}`], root)
}

// The `.kit/` pack the export was rehearsed on gives way to kit's release, in devDependencies and as
// the peer minimum, so the published package carries no `file:` spec. The peer floor is written by
// `peer-floor-raise.ts`: `pnpm add --save-peer` would save `^<resolved>`, a cap on one minor.
function kit_release({ root, state }: LaunchContext): void {
	const range = theme_launch_plan.kit_target(String(state.kit_latest))

	pnpm(['add', '-D', `${KIT_PACKAGE}@${range}`], root)
	peer_floor_raise.raise(root, KIT_PACKAGE)
	pnpm(['build'], root)
	pnpm(['test'], root)
	commit_to_main(root, `Point kit at release ${range}`)
}

// Spawned as the `pnpm` binary, not through the shell: safe-chain's `pnpm` shell function keeps the
// web login from finishing (`ERR_PNPM_WEBAUTH_TIMEOUT`), and execa never sees that function.
function login({ root }: LaunchContext): void {
	pnpm(['login'], root)
}

function repository({ root }: LaunchContext): void {
	start_exec.create_github_repository(path.basename(root), 'public', root)
}

function push({ root }: LaunchContext): void {
	git(['push', '--set-upstream', 'origin', MAIN], root)
}

function labels(): void {
	repository_labels.ensure_labels(GH_REPOSITORY)
}

// The first version by hand: npm's trusted publishing needs the package to exist. pnpm asks for the
// browser 2FA step on this terminal.
function publish({ root }: LaunchContext): void {
	pnpm(['publish', '--access', 'public'], root)
}

// `josh sync` hands `publish.yml` only to a package npm already carries under kit's scope
// (`npm-publish-files.ts`), so it runs after the publish; a registry that has not caught up yet leaves
// it out, and the run stops for a retry.
function sync({ root, state }: LaunchContext): void {
	pnpm(['josh', 'sync'], root)

	if (!existsSync(path.join(root, npm_publish_files.PUBLISH_WORKFLOW))) {
		throw new Error(
			`josh sync wrote no ${npm_publish_files.PUBLISH_WORKFLOW}: npm does not list ${state.package_name} yet. Wait a minute, then run josh theme:launch again.`,
		)
	}

	commit_to_main(root, 'Add publish.yml and kit files from josh sync')
	push({ root, state, slug: undefined })
}

// The writes `josh sync` and `josh doctor` print as remediation, sent rather than printed: here the
// person runs the command for a repository it has just created.
function settings({ root }: LaunchContext): void {
	const requests = [
		...security_updates_logic.enable_requests(GH_REPOSITORY),
		auto_merge_setting_logic.enable_request(GH_REPOSITORY),
	]

	for (const request of requests) git_gh_exec.exec_gh_api_sync({ ...request, cwd: root })
}

function trust_fallback(context: LaunchContext, slug: string): string {
	return [
		`npm trust failed; on npmjs.com, ${context.state.package_name} → Settings → Trusted Publisher:`,
		'  Publisher: GitHub Actions',
		`  Organization or user: ${path.posix.dirname(slug)}`,
		`  Repository: ${path.posix.basename(slug)}`,
		`  Workflow filename: ${WORKFLOW_FILE}`,
		'  Environment name: empty',
		'  Allowed Actions: "npm publish" checked',
		'  Save with "Set up connection", then run pnpm josh theme:launch again.',
	].join('\n')
}

// npm run from an empty directory: npm refuses to run inside a project whose `devEngines` names pnpm
// (EBADDEVENGINES, `npm-registry.ts` → `view`). Interactive runs answer on this terminal.
function npm_outside_project(args: ReadonlyArray<string>, is_interactive: boolean): NpmResult {
	const directory = mkdtempSync(path.join(tmpdir(), 'josh-theme-launch-'))
	const stdio = is_interactive ? INTERACTIVE_STDIO : 'pipe'

	try {
		const result = execaSync('npm', args, { cwd: directory, stdio, reject: false })

		return { is_success: result.exitCode === 0, stderr: result.stderr }
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
}

// npm's trusted publishing matches `<owner>/<repo>` exactly, read from `repository.url`.
function trust_slug(context: LaunchContext): string {
	if (context.slug !== undefined) return context.slug

	throw new Error(
		`${context.state.package_name}'s package.json has no GitHub repository.url, which npm trust needs. Add "repository": { "url": "git+https://github.com/<owner>/<repo>.git" }, then run josh theme:launch again.`,
	)
}

// npm keeps its own login: with pnpm 12 logged in, `npm whoami` still answered E401 (seen
// 2026-12-13), so the trust step logs npm in itself. Unverified: whether `npm trust` asks for 2FA; a
// failure stops the launch before `release` with the web form's fields, and the next run resumes.
function trust(context: LaunchContext): void {
	const slug = trust_slug(context)

	if (!npm_outside_project(['whoami'], false).is_success) npm_outside_project(['login'], true)
	const args = ['trust', 'github', context.state.package_name, '--file', WORKFLOW_FILE]
	const repository_args = ['--repo', slug, '--allow-publish', '--yes']

	const result = npm_outside_project([...args, ...repository_args], true)

	if (result.is_success || ALREADY_TRUSTED.test(result.stderr)) return
	throw new Error(trust_fallback(context, slug))
}

function release({ root }: LaunchContext): void {
	pnpm(['josh', 'release'], root)
}

const STEP_ACTIONS: Readonly<Record<LaunchStep, StepAction>> = {
	merge_wip,
	kit_release,
	login,
	repository,
	push,
	labels,
	publish,
	sync,
	settings,
	trust,
	release,
}

function run_step(step: LaunchStep, context: LaunchContext, done: ReadonlyArray<LaunchStep>): void {
	try {
		STEP_ACTIONS[step](context)
	} catch (error) {
		const cause = error instanceof Error ? error.message : String(error)

		throw new Error(theme_launch_plan.progress_report(step, done, cause), { cause: error })
	}
}

function run_steps(steps: ReadonlyArray<LaunchStep>, context: LaunchContext): void {
	git(['switch', MAIN], context.root)

	for (const [index, step] of steps.entries()) {
		console.info(
			`\n[${String(index + 1)}/${String(steps.length)}] ${theme_launch_plan.STEP_LABELS[step]}`,
		)
		run_step(step, context, steps.slice(0, index))
	}
}

const theme_launch_steps = { npm_outside_project, run_steps, KIT_PACKAGE, WORKFLOW_FILE }

export { theme_launch_steps }
export type { LaunchContext }
