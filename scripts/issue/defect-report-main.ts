#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { defect_report_cli } from './defect-report-cli'

// The `josh defect:report` entry, kept apart from `defect-report-cli.ts` so a bundle carrying that
// module never fires this guard (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await defect_report_cli.run(process.argv.slice(ARGV_OFFSET))
}
