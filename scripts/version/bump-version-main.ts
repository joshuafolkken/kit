#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { run_bump_version } from './bump-version'

// The `josh bump` entry, kept apart from `bump-version.ts` because `release-publish.ts` imports that
// one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = run_bump_version(process.argv.slice(ARGV_OFFSET))
}
