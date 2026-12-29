import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { git_location_environment } from '#scripts/git/git-location-environment'
import { temporary_directory } from '#tools/test/temporary-directory'
import { hook_command_rewrite } from './hook-command-rewrite'
import { hook_launch } from './hook-launch'

const make_directory = temporary_directory()

const GIT_INIT_TIMEOUT_MS = 10_000
// Where Claude Code names the project root for a hook command (`hook-launch.ts`).
const PROJECT_DIRECTORY_VARIABLE = 'CLAUDE_PROJECT_DIR'
const { RUN_HOOK_SCRIPT } = hook_launch
const RUN_HOOK_SOURCE = fileURLToPath(new URL(`../../${RUN_HOOK_SCRIPT}`, import.meta.url))

interface HookResult {
	status: SpawnSyncReturns<string>['status']
	stdout: string
	stderr: string
}

interface CheckoutOptions {
	git_overrides?: Record<string, string>
	is_external_git?: boolean
	// Name the checkout's root as Claude Code does; left out, the command runs as Codex runs it.
	is_project_directory_named?: boolean
	// Install the real launcher with one stub bundle in place of the built guards.
	is_partial_install?: boolean
	// Run the command from a subdirectory of the checkout rather than its root.
	is_nested?: boolean
}

// The installed package as a hook command finds it: the real launcher, and one stub bundle in place of
// the built guards.
function create_partial_install(temporary_root: string): void {
	const package_root = path.join(temporary_root, 'node_modules/@joshuafolkken/kit')
	const hook_path = path.join(package_root, 'dist/hooks/pretool-guard.js')
	const launcher_path = path.join(package_root, RUN_HOOK_SCRIPT)

	mkdirSync(path.dirname(hook_path), { recursive: true })
	mkdirSync(path.dirname(launcher_path), { recursive: true })
	writeFileSync(path.join(package_root, 'package.json'), '{}')
	writeFileSync(hook_path, "process.stdout.write('guard ran')")
	copyFileSync(RUN_HOOK_SOURCE, launcher_path)
}

function execution_directory(temporary_root: string, is_nested: boolean): string {
	if (!is_nested) return temporary_root

	const nested_root = path.join(temporary_root, 'src')

	mkdirSync(nested_root)

	return nested_root
}

// A failed or hung `git init` would leave the hook running outside a checkout, so every case after it
// would assert against the wrong setup; it is bounded and refused rather than ignored.
function initialize_repository(
	git_arguments: ReadonlyArray<string>,
	temporary_root: string,
	git_environment: NodeJS.ProcessEnv,
): void {
	const result = spawnSync('git', git_arguments, {
		cwd: temporary_root,
		encoding: 'utf8',
		env: git_environment,
		timeout: GIT_INIT_TIMEOUT_MS,
	})

	if (result.status !== 0) {
		throw new Error(
			`git ${git_arguments.join(' ')} failed: ${result.error?.message ?? result.stderr}`,
		)
	}
}

// A hook exports `GIT_DIR` and friends, so the fixture's own `git init` would otherwise act on the
// checkout the gate is running in rather than on the temporary directory. A Claude Code session's
// `CLAUDE_PROJECT_DIR` would likewise send a fixture's hook command to that session's checkout.
function fresh_git_environment(): NodeJS.ProcessEnv {
	return {
		...process.env,
		...git_location_environment.location_free_environment(),
		[PROJECT_DIRECTORY_VARIABLE]: undefined,
	}
}

function checkout_environment(temporary_root: string, options: CheckoutOptions): NodeJS.ProcessEnv {
	const metadata_root = path.join(temporary_root, 'metadata')
	const project_directory = options.is_project_directory_named ? temporary_root : undefined
	const git_environment = {
		...fresh_git_environment(),
		[PROJECT_DIRECTORY_VARIABLE]: project_directory,
	}
	const git_arguments = options.is_external_git
		? ['init', '--bare', '-q', metadata_root]
		: ['init', '-q']

	initialize_repository(git_arguments, temporary_root, git_environment)

	if (options.is_external_git) {
		return { ...git_environment, GIT_DIR: metadata_root, GIT_WORK_TREE: temporary_root }
	}

	return { ...git_environment, ...options.git_overrides }
}

function run_in_temporary_checkout(command: string, options: CheckoutOptions = {}): HookResult {
	const temporary_root = make_directory('kit-hook-bootstrap-')
	const hook_environment = checkout_environment(temporary_root, options)

	if (options.is_partial_install === true) create_partial_install(temporary_root)

	const { status, stdout, stderr } = spawnSync('sh', ['-c', command], {
		cwd: execution_directory(temporary_root, options.is_nested === true),
		encoding: 'utf8',
		env: hook_environment,
	})

	return { status, stdout, stderr }
}

// The command a consumer's file carries once the rewrite has run over a file holding `command`.
function consumer_command(command: string, is_codex = false): string {
	const text = hook_command_rewrite.rewrite_hook_commands(JSON.stringify({ command }), is_codex)

	return (JSON.parse(text) as { command: string }).command
}

const hook_command_bootstrap = {
	PROJECT_DIRECTORY_VARIABLE,
	consumer_command,
	fresh_git_environment,
	initialize_repository,
	run_in_temporary_checkout,
}

export { hook_command_bootstrap }
