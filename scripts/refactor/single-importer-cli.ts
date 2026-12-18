#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { single_importer } from './single-importer'

// The `josh refactor:single-importer` entry point. It takes no arguments: the files are every file
// the lint reads, so the count is comparable from one run to the next.

if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await single_importer.run(process.cwd())
}
