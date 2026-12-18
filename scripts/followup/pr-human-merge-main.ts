#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { pr_human_merge } from './pr-human-merge'

// The `josh pr:human-merge` entry, kept apart from `pr-human-merge.ts` because other modules import
// that one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await pr_human_merge.run(process.argv.slice(ARGV_OFFSET))
}
