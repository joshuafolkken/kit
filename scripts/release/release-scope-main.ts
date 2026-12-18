#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { release_scope_cli } from './release-scope-cli'

// The `josh release:scope` entry, kept apart from `release-scope-cli.ts` because other modules import
// that one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await release_scope_cli.run(process.argv.slice(ARGV_OFFSET))
}
