#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { role_rules_cli } from './role-rules-cli'

// The `josh role:rules` entry, kept apart from `role-rules-cli.ts` because `measure-weekly-cli.ts`
// imports that one: a bundle is one file, so a main guard there would fire for every command that
// carries it (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await role_rules_cli.run(process.argv.slice(ARGV_OFFSET))
}
