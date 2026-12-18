#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { upstream_interrupt_cli } from './upstream-interrupt-cli'

// The `josh upstream:interrupt` entry, kept apart from `upstream-interrupt-cli.ts` so the module stays
// importable without a main guard that a bundle would fire (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await upstream_interrupt_cli.run(process.argv.slice(ARGV_OFFSET))
}
