#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { issue_comment_cli } from './issue-comment-cli'

// The `josh issue:comment` entry, kept apart from `issue-comment-cli.ts` because other modules import
// that one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await issue_comment_cli.run(process.argv.slice(ARGV_OFFSET))
}
