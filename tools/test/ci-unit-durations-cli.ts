#!/usr/bin/env tsx
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cli_flags } from '#scripts/lib/cli-flags'
import { error_text } from '#scripts/lib/error-message'
import { unit_durations } from '#scripts/test/unit-durations'
import { ci_unit_durations } from './ci-unit-durations'
import { ci_unit_durations_fetch } from './ci-unit-durations-fetch'

// `josh test:durations [--runs <n>] [--dry-run]` — rewrites the record the CI unit shards are balanced
// by (`unit-durations.json`) whole, from the per-file median test time of the latest successful
// `pull_request` CI runs. `--dry-run` prints the record instead of writing it.

const ARGV_OFFSET = 2
const FAILURE_EXIT_CODE = 1
const SUCCESS_EXIT_CODE = 0
const DEFAULT_RUNS = 5
const USAGE = 'Usage: josh test:durations [--runs <n>] [--dry-run]'

interface Options {
	runs: number
	is_dry_run: boolean
}

const FLAGS = { runs: { type: 'string' }, 'dry-run': { type: 'boolean' } } as const

// The options, or `undefined` for anything the usage line does not name.
function options_of(argv: ReadonlyArray<string>): Options | undefined {
	const values = cli_flags.values_of(argv, FLAGS)
	const runs = cli_flags.to_positive(values?.runs ?? String(DEFAULT_RUNS))
	if (values === undefined || runs === undefined) return undefined

	return { runs, is_dry_run: values['dry-run'] === true }
}

async function refresh(options: Options, root: string): Promise<number> {
	const runs = await ci_unit_durations_fetch.recent_durations(options.runs)

	if (runs.length === 0) {
		console.error('test:durations — no successful CI run timed its unit files')

		return FAILURE_EXIT_CODE
	}

	const text = ci_unit_durations.format_record(ci_unit_durations.median_record(runs))
	if (options.is_dry_run) process.stdout.write(text)
	else writeFileSync(path.join(root, unit_durations.RECORD_FILE), text)
	console.error(`test:durations — median of ${String(runs.length)} CI run(s)`)

	return SUCCESS_EXIT_CODE
}

// gh's own failure becomes one line, not a stack trace.
async function run(argv: ReadonlyArray<string>, root: string = process.cwd()): Promise<number> {
	const options = options_of(argv)

	if (options === undefined) {
		console.error(USAGE)

		return FAILURE_EXIT_CODE
	}

	try {
		return await refresh(options, root)
	} catch (error) {
		console.error(`test:durations — ${error_text.message_of(error)}`)

		return FAILURE_EXIT_CODE
	}
}

const ci_unit_durations_cli = { USAGE, options_of, run }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	process.exitCode = await run(process.argv.slice(ARGV_OFFSET))
}

export { ci_unit_durations_cli }
