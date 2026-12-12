#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { run_board_cli } from './run-board-cli'
import { run_board_replay } from './run-board-replay'

// The `josh board:replay` entry, kept apart from `run-board-replay.ts` because `board:compare` imports
// that one (joshuafolkken/kit#8754): a main guard there would fire for every command that carries it.
if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await run_board_replay.run(
		cli_entry.command_arguments(),
		run_board_cli.live_ports(false),
	)
}
