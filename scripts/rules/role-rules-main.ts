#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { role_rules_cli } from './role-rules-cli'

// The `josh role:rules` entry, kept apart from `role-rules-cli.ts` because `measure-weekly-cli.ts`
// imports that one: a bundle is one file, so a main guard there would fire for every command that
// carries it (joshuafolkken/kit#4186).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await role_rules_cli.run(process.argv.slice(ARGV_OFFSET))
}
