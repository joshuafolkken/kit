#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { pr_classification } from './pr-classification'

// The `josh pr:classification` entry, kept apart from `pr-classification.ts` because other modules
// import that one: a bundle is one file, so a main guard there would fire for every command that
// carries it (joshuafolkken/kit#4186).
if (cli_entry.is_main(import.meta.url)) {
	const event_path = process.env['GITHUB_EVENT_PATH']
	if (!event_path) throw new Error('GITHUB_EVENT_PATH is required')

	const error = pr_classification.check_event(event_path)

	if (error) {
		console.error(`::error::${error}`)
		process.exitCode = 1
	}
}
