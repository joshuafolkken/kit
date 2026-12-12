#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { run_prep_cli } from './run-prep-cli'

// The `josh run:prep` entry, kept apart from `run-prep-cli.ts` because other modules import that
// one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await run_prep_cli.run(cli_entry.command_arguments())
}
