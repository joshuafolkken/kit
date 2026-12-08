#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { single_importer } from './single-importer'

// The `josh refactor:single-importer` entry point. It takes no arguments: the files are every file
// the lint reads, so the count is comparable from one run to the next.

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	process.exitCode = await single_importer.run(process.cwd())
}
