#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { run_ship_wait_cli } from './run-ship-wait-cli'

// The `josh ship:wait` entry, kept apart from `run-ship-wait-cli.ts` because `ship --detach` imports
// that one (`run-ship-detach-wait.ts`): a bundle is one file, so a main guard there would fire for
// every command that carries it (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await run_ship_wait_cli.run(cli_entry.command_arguments())
}
