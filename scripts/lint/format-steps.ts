import { direct_launch } from '#scripts/build/local-bin'
import { project_checks } from '#scripts/gate/project-checks'
import type { ChangedFileScope } from '#scripts/git/changed-file-scope'
import { lane_cache_run } from '#scripts/lane/lane-cache-run'
import { execa } from 'execa'
import { eslint_cache_dependencies } from './eslint-cache-dependencies'
import { eslint_heap } from './eslint-heap'
import { lint_related_scope } from './lint-related-scope'
import { lint_shard } from './lint-shard'
import { linter_choice, type Linter } from './linter-choice'

interface FormatStep {
	check: Linter | 'prettier'
	args: ReadonlyArray<string>
}

// Every formatter finishes before the next starts, even when it reports unfixed problems.
async function in_order<T, R>(
	steps: ReadonlyArray<T>,
	execute: (step: T) => Promise<R>,
): Promise<Array<R>> {
	const results: Array<R> = []

	for (const step of steps) {
		// eslint-disable-next-line no-await-in-loop -- formatters rewrite the same files in order
		results.push(await execute(step))
	}

	return results
}

async function run_step(step: FormatStep, directory: string): Promise<number> {
	const environment =
		step.check === 'eslint' ? { env: eslint_heap.environment(), extendEnv: false } : {}
	const launch = direct_launch(directory, step.args)
	const result = await execa(launch.file, [...launch.args], {
		cwd: directory,
		stdio: 'inherit',
		reject: false,
		...environment,
	})

	return result.exitCode ?? 1
}

// Oxlint is never skipped: the configuration that chose it is what asks for it.
function skip_reason(check: FormatStep['check'], directory: string): string | undefined {
	if (check === 'oxlint') return undefined

	return check === 'eslint'
		? project_checks.eslint_skip_reason(directory)
		: project_checks.prettier_skip_reason(directory)
}

async function run_unless_skipped(step: FormatStep, directory: string): Promise<number> {
	const reason = skip_reason(step.check, directory)
	if (reason === undefined) return await run_step(step, directory)
	console.info(project_checks.skip_notice(step.check, reason))

	return 0
}

async function run(
	steps: ReadonlyArray<FormatStep>,
	cache_file: string,
	directory: string,
): Promise<number> {
	const results = await in_order(steps, async (step) => {
		if (step.check !== 'eslint') return await run_unless_skipped(step, directory)

		return await eslint_cache_dependencies.guard(
			cache_file,
			async () => await run_unless_skipped(step, directory),
			directory,
		)
	})

	return results.find((code) => code !== 0) ?? 0
}

// The resolved lint scope is authoritative; never replace a file list with the whole tree.
async function run_scoped(scope: ChangedFileScope, directory: string): Promise<number> {
	const files = scope.mode === 'all' ? [lint_shard.WHOLE_TREE] : scope.files
	const caches = lint_related_scope.RELATED_FIX_CACHES
	const check = linter_choice.linter_of(directory)
	const args = [...lint_related_scope.linter_arguments(files, caches, directory), '--fix']
	const prettier = lint_related_scope.prettier_arguments(files, caches, directory)
	const steps: Array<FormatStep> = [{ check, args }]

	// Basic read-only lint expands a non-Web list; scoped writers must omit that fallback.
	if (scope.mode === 'all' || !prettier.includes(project_checks.WEB_FILES)) {
		steps.push({
			check: 'prettier',
			args: prettier.map((argument) => (argument === '--check' ? '--write' : argument)),
		})
	}

	if (check === 'oxlint') return await run(steps, caches.eslint_file, directory)

	return await lane_cache_run.run(
		caches.eslint_file,
		async () => await run(steps, caches.eslint_file, directory),
		directory,
	)
}

const format_steps = { in_order, run, run_scoped }

export { format_steps }
