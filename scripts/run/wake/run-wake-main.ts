#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { run_wake_cli } from './run-wake-cli'

// The `josh run:wake` entry, and the script `--start` spawns with `--loop`. It is kept apart from
// `run-wake-cli.ts` because `backlogrun-cli.ts` and `backlogrun-restart.ts` import that one: a bundle
// is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await run_wake_cli.run(cli_entry.command_arguments())
}
