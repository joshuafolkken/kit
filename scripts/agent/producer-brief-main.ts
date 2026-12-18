#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { producer_brief } from './producer-brief'

// The `josh producer:brief` entry, kept apart from `producer-brief.ts` so a test imports the logic
// without the main guard (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = producer_brief.run(process.argv.slice(ARGV_OFFSET))
}
