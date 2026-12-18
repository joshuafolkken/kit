#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { backlog_offer_cli } from './backlog-offer-cli'

// The `josh backlog:offer` entry, kept apart from `backlog-offer-cli.ts` because other modules import
// that one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await backlog_offer_cli.run(process.argv.slice(ARGV_OFFSET))
}
