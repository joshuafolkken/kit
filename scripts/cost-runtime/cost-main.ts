#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { cost_cli } from './cost-cli'

// The `josh cost` entry, kept apart from `cost-cli.ts` because `implementation-cut.ts` imports that
// one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = cost_cli.run(process.argv.slice(ARGV_OFFSET))
}
