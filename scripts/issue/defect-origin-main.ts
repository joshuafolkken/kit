#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { defect_origin_cli } from './defect-origin-cli'

// The `josh defect:origin` entry, kept apart from `defect-origin-cli.ts` so a bundle carrying that
// module never fires this guard (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await defect_origin_cli.run(process.argv.slice(ARGV_OFFSET))
}
