#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { issue_rework_candidates_cli } from './issue-rework-candidates-cli'

// The `josh issue:rework-candidates` entry, kept apart from `issue-rework-candidates-cli.ts` so a
// bundle carrying that module never fires this guard (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await issue_rework_candidates_cli.run(process.argv.slice(ARGV_OFFSET))
}
