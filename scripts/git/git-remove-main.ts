#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { git_remove } from './git-remove'

// The `josh git:remove` entry, kept apart from `git-remove.ts` so a test imports the logic without
// the main guard (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await git_remove.run(process.argv.slice(ARGV_OFFSET))
}
