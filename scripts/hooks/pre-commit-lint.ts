#!/usr/bin/env tsx
import { core_budget } from '#scripts/gate/core-budget'
import { pre_commit_lint_switch } from '#scripts/hooks/pre-commit-lint-switch'
import { hook_decision } from '#scripts/josh/hook-decision'
import {
	CSPELL_COMMIT_CACHE_FLAGS,
	ESLINT_COMMIT_CACHE_FILE,
	ESLINT_COMMIT_CACHE_FLAGS,
	PRETTIER_CACHE_FLAGS,
} from '#scripts/josh/josh-command-types'
import { FAIL_EXIT_CODE } from '#scripts/lib/buffered-process'
import { cli_entry } from '#scripts/lib/cli-entry'
import { resolve_spawn_exit } from '#scripts/lib/spawn-exit'
import { eslint_cache_dependencies } from '#scripts/lint/eslint-cache-dependencies'
import { eslint_daemon } from '#scripts/lint/eslint-daemon'
import { eslint_daemon_calls } from '#scripts/lint/eslint-daemon-calls'
import { linter_choice } from '#scripts/lint/linter-choice'
import { execa } from 'execa'

// The pre-commit hook's cspell, prettier and eslint runs over the staged files. They go through here
// rather than a bare `pnpm exec` in `lefthook/base.yml` so each cache location comes from the
// constant its ignore rules are asserted against (joshuafolkken/kit#3948) — a YAML copy would keep
// writing the old file the day that constant moves.
//
// cspell and eslint write the hook's own files: a staged-files cspell run prunes every entry it did
// not visit, and `--quiet` stores eslint reports without their warnings. Prettier does neither, so
// it shares the gate's file and a commit right after a green gate checks nothing twice.

const ARGV_OFFSET = 2
const USAGE_ERROR_EXIT_CODE = 2
const PNPM = 'pnpm'
const ESLINT = 'eslint'

const TOOL_ARGUMENTS: Readonly<Record<string, ReadonlyArray<string>>> = {
	cspell: [
		'exec',
		'cspell',
		'lint',
		'--no-must-find-files',
		'--no-progress',
		...CSPELL_COMMIT_CACHE_FLAGS,
	],
	prettier: ['exec', 'prettier', '--check', '--ignore-unknown', ...PRETTIER_CACHE_FLAGS],
	eslint: ['exec', 'eslint', '--quiet', ...ESLINT_COMMIT_CACHE_FLAGS],
}
const OXLINT_ARGUMENTS = [...linter_choice.oxlint_arguments([]), '--quiet']

// **Each tool claims its place in the core budget** (joshuafolkken/kit#3944): lefthook starts the three
// in parallel, and off the ledger every other lane's admission saw them only as foreign load. Each is
// one process over the staged files — the one-process shape the whole-tree scan's weight already
// names.
// The key is the one `CORE_WEIGHTS` and `MEMORY_MB` both declare the tool under.
type ToolBudget = 'spell_check' | 'format' | 'eslint_scan'

const TOOL_BUDGETS: Readonly<Record<string, ToolBudget>> = {
	cspell: 'spell_check',
	prettier: 'format',
	eslint: 'eslint_scan',
}

const SUCCESS_EXIT_CODE = 0

const USAGE = `Usage: josh pre-commit-lint <${Object.keys(TOOL_ARGUMENTS).join('|')}> [files...]`
const END_OF_OPTIONS = '--'

// `eslint` names the lint step in every project's `lefthook/base.yml`; the project's configuration
// says which linter answers it.
function runs_oxlint(tool: string): boolean {
	return tool === ESLINT && linter_choice.uses_oxlint()
}

function memory_of(tool: string, budget: ToolBudget): number {
	return core_budget.MEMORY_MB[runs_oxlint(tool) ? 'oxlint' : budget]
}

// The staged files follow `--`, so a file named `--plugin=x.mjs` is read as a file, never as an
// option that loads code (joshuafolkken/kit#4634).
function build_arguments(
	tool: string,
	staged_files: ReadonlyArray<string>,
): ReadonlyArray<string> | undefined {
	const tool_arguments = runs_oxlint(tool) ? OXLINT_ARGUMENTS : TOOL_ARGUMENTS[tool]
	if (tool_arguments === undefined) return undefined

	return [...tool_arguments, END_OF_OPTIONS, ...staged_files]
}

// eslint goes through the lane's warm daemon when one is reachable (joshuafolkken/kit#4358): the same
// argument list and the same cache file, without paying the config and plugin load per commit. It
// runs inside the tool's core-budget reservation like the cold route does.
//
// A merge or checkout can change only the files a staged file imports, and the content cache keeps
// the staged file's verdict: its entry is dropped first when they changed (joshuafolkken/kit#4415).
async function run_eslint(
	command_arguments: ReadonlyArray<string>,
	staged_count: number,
): Promise<number> {
	const call = { caller: eslint_daemon_calls.DAEMON_CALLER.PRE_COMMIT, files: staged_count }
	const result = await eslint_cache_dependencies.guard(
		ESLINT_COMMIT_CACHE_FILE,
		async () => await eslint_daemon.run_or_cold(command_arguments, call),
	)
	if (result.output !== '') process.stdout.write(result.output)

	return result.exit_code ?? FAIL_EXIT_CODE
}

async function run_tool(command_arguments: ReadonlyArray<string>): Promise<number> {
	const result = await execa(PNPM, command_arguments, { stdio: 'inherit', reject: false })

	return resolve_spawn_exit(PNPM, result)
}

async function run_reserved(tool: string, staged_files: ReadonlyArray<string>): Promise<number> {
	const command_arguments = build_arguments(tool, staged_files) ?? []
	if (tool !== ESLINT || runs_oxlint(tool)) return await run_tool(command_arguments)

	return await run_eslint(command_arguments, staged_files.length)
}

function is_switched_on(): boolean {
	return hook_decision.is_switch_enabled(pre_commit_lint_switch.SWITCH_ENV_KEY)
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const [tool = '', ...staged_files] = argv
	const budget = TOOL_BUDGETS[tool]

	if (budget === undefined) {
		console.error(USAGE)

		return USAGE_ERROR_EXIT_CODE
	}

	if (!is_switched_on()) return SUCCESS_EXIT_CODE

	return await core_budget.with_command_reservation(
		core_budget.CORE_WEIGHTS[budget],
		async () => await run_reserved(tool, staged_files),
		{ memory_mb: memory_of(tool, budget), command: `pre-commit ${tool}` },
	)
}

if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await run(process.argv.slice(ARGV_OFFSET))
}

const pre_commit_lint = { build_arguments, run, USAGE_ERROR_EXIT_CODE }

export { pre_commit_lint }
