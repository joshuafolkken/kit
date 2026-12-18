#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { test_red } from './test-red'

// The `josh test:red` entry, kept apart from `test-red.ts` because `test-red-commit.ts` imports that
// one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await test_red.main(process.argv.slice(ARGV_OFFSET))
}
