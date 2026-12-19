#!/usr/bin/env tsx
import { gh_spawn } from '#scripts/gh/gh-spawn'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { cli_entry } from '#scripts/lib/cli-entry'
import { repo_apply } from './repo-apply'
import { repo_diff_logic, type ApplyMode } from './repo-diff-logic'
import { repo_write } from './repo-write'

// `josh repo:apply` — compare the repository's GitHub settings with `repo-definition.ts`.
// - no flag: the additive diff; `--enforce`: the enforce-mode diff. Both read only, and exit non-zero
//   on drift or on anything unreadable.
// - `--apply`: write the additive entries; `--enforce --apply`: the turn-off / change entries too.
//   Exits non-zero when a write failed or anything is unreadable. A person runs it: the `repo-admin`
//   row refuses it to an agent.

const ARGV_OFFSET = 2
const APPLY_FLAG = '--apply'
const ENFORCE_FLAG = '--enforce'
const FAILURE_EXIT_CODE = 1

function mode_of(argv: ReadonlyArray<string>): ApplyMode {
	return argv.includes(ENFORCE_FLAG) ? 'enforce' : 'additive'
}

function apply(repo: string | undefined, mode: ApplyMode): number {
	if (repo !== undefined) return repo_write.apply(repo, PROJECT_ROOT, mode)
	console.error('josh repo:apply: the repository could not be resolved (`gh` unauthenticated?).')

	return FAILURE_EXIT_CODE
}

function run(argv: ReadonlyArray<string>): number {
	const repo = gh_spawn.get_repo_name_with_owner()
	const mode = mode_of(argv)
	if (argv.includes(APPLY_FLAG)) return apply(repo, mode)
	const entries = repo_apply.report_repo_settings_section(repo, PROJECT_ROOT, mode)

	return repo_diff_logic.has_failure(entries) ? FAILURE_EXIT_CODE : 0
}

function main(argv: ReadonlyArray<string>): void {
	process.exitCode = run(argv)
}

const repo_apply_cli = { run }

if (cli_entry.is_main(import.meta.url)) main(process.argv.slice(ARGV_OFFSET))

export { repo_apply_cli }
