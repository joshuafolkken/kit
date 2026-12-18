#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { pr_human_merge } from './pr-human-merge'

// The `josh pr:human-merge` entry, kept apart from `pr-human-merge.ts` because other modules import
// that one: a bundle is one file, so a main guard there would fire for every command that carries it
// (joshuafolkken/kit#4186).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const ARGV_OFFSET = 2

	process.exitCode = await pr_human_merge.run(process.argv.slice(ARGV_OFFSET))
}
