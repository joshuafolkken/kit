#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { issue_lint_cli } from './issue-lint-cli'

// The `josh issue:lint` entry, kept apart from `issue-lint-cli.ts` because other modules import that
// one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const PATH_ARGUMENT_INDEX = 2

	process.exitCode = await issue_lint_cli.run(process.argv[PATH_ARGUMENT_INDEX])
}
