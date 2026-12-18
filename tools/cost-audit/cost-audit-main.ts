#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { cost_audit_cli } from './cost-audit-cli'

// The `josh cost:audit` entry, kept apart from `cost-audit-cli.ts` because `retrospective-cli.ts`
// imports that one: a bundle is one file, so a main guard there would fire for every command that
// carries it (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await cost_audit_cli.run(process.argv.slice(ARGV_OFFSET))
}
