#!/usr/bin/env tsx
import { gh_spawn } from '#scripts/gh/gh-spawn'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { cli_entry } from '#scripts/lib/cli-entry'
import { repo_apply } from './repo-apply'
import { repo_diff_logic } from './repo-diff-logic'

// `josh repo:apply` — compare the repository's GitHub settings with `repo-definition.ts` and print
// the diff. Read-only in this build: `--apply` (additive) and `--enforce` are refused until the
// writes land. Exits non-zero on drift or on anything unreadable.

const ARGV_OFFSET = 2
const WRITE_FLAGS: ReadonlyArray<string> = ['--apply', '--enforce']
const FAILURE_EXIT_CODE = 1

function run(argv: ReadonlyArray<string>): number {
	const refused = argv.filter((argument) => WRITE_FLAGS.includes(argument))

	if (refused.length > 0) {
		console.error(
			`josh repo:apply: ${refused.join(', ')} is not yet implemented in this build — run \`pnpm josh repo:apply\` without flags for the read-only diff.`,
		)

		return FAILURE_EXIT_CODE
	}

	const repo = gh_spawn.get_repo_name_with_owner()
	const entries = repo_apply.report_repo_settings_section(repo, PROJECT_ROOT)

	return repo_diff_logic.has_failure(entries) ? FAILURE_EXIT_CODE : 0
}

function main(argv: ReadonlyArray<string>): void {
	process.exitCode = run(argv)
}

const repo_apply_cli = { WRITE_FLAGS, run }

if (cli_entry.is_main(import.meta.url)) main(process.argv.slice(ARGV_OFFSET))

export { repo_apply_cli }
