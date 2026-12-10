#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { no_theme_root } from '#tools/test/no-theme-root'

// The `josh command:derive` entry. The run-board usage lists every theme value the names table finds as
// it loads (`run-board-theme-names.ts`), so a `josh-theme-*` repository beside the checkout wrote its
// value into kit's docs. Discovery is pinned the way the unit suites pin it (`no-theme-root.ts`) before
// `command-derive.ts` and the command map load. Every argument, `--check` included, goes to it as given.

const ARGV_OFFSET = 2

async function main(
	argv: ReadonlyArray<string> = process.argv.slice(ARGV_OFFSET),
): Promise<number> {
	Object.assign(process.env, no_theme_root.ENVIRONMENT)
	const { command_derive } = await import('./command-derive')

	return command_derive.main(argv)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main()

const command_derive_main = { main }

export { command_derive_main }
