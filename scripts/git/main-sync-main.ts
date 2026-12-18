#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { main_sync } from './main-sync'

// The `josh main:sync` entry, kept apart from `main-sync.ts` because `observations-flush.ts` imports
// that one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await main_sync.run(process.argv.slice(ARGV_OFFSET))
}
