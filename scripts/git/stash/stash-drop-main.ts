#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { stash_drop_cli } from './stash-drop-cli'

// The `josh stash:drop` entry, kept apart from `stash-drop-cli.ts` the way `stash-pop-main.ts` is: a
// bundle is one file, so a main guard in the library would fire for every command that carries it.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await stash_drop_cli.run(process.argv.slice(ARGV_OFFSET))
}
