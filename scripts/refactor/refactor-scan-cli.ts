#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { refactor_scan } from './refactor-scan'

// The `josh refactor:scan` entry point. It takes no arguments: the scope is the changed files, or
// `scripts/` when nothing changed, decided the same way for every run.

if (cli_entry.is_main(import.meta.url)) {
	process.exitCode = await refactor_scan.run_scan()
}
