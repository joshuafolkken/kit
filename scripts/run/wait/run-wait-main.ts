#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { run_wait_cli } from './run-wait-cli'

// The `josh wait` entry, kept apart from `run-wait-cli.ts` so a bundle that imports the CLI module
// does not fire this guard (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await run_wait_cli.run(cli_entry.command_arguments())
}
