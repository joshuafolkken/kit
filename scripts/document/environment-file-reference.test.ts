import { readFileSync } from 'node:fs'
import { package_file } from '#scripts/claude/skill-fixture'
import { COMMAND_MAP } from '#scripts/josh/josh-command-map'
import { OPTIONAL_ENV_FILE_FLAGS, type CommandEntry } from '#scripts/josh/josh-command-types'
import { describe, expect, it } from 'vitest'
import { read_document } from './ai-document-fixture'
import { document_scan } from './document-scan'

// The reference must name exactly the commands that load `.env`, both ways: a command that starts
// loading it without being listed fails, and so does a listed command that no longer loads it
// (joshuafolkken/kit#3601). A command loads the file one of two ways — its registry entry carries
// the `--env-file-if-exists` flag, or its script calls the loader itself, which the hooks do because
// declaring the flag would cost them in-process dispatch (`josh-commands-development.ts`).
const REFERENCE = 'docs/environment-variables.md'
// The list sits between these two sentences; the second opens the commands that do *not* load it,
// whose examples must not be counted.
const LIST_START = 'Only these load `.env` themselves'
const LIST_END = 'Every other command'
// `respond_from_stdin` is `hook-decision.ts`'s wrapper that loads the file before running a guard, so
// a guard calling it loads it without naming the loader.
const LOADER_CALL = /\b(?:load_environment_file|respond_from_stdin)\(/u

function by_name(left: string, right: string): number {
	return left.localeCompare(right)
}

function carries_flag(entry: CommandEntry): boolean {
	const flags = entry.tsx_arguments ?? []

	return OPTIONAL_ENV_FILE_FLAGS.every((flag) => flags.includes(flag))
}

function calls_loader(source: string): boolean {
	return LOADER_CALL.test(source)
}

function loads_environment_file(entry: CommandEntry): boolean {
	if (carries_flag(entry)) return true
	if (entry.script === undefined) return false

	return calls_loader(readFileSync(package_file(entry.script), 'utf8'))
}

function loading_commands(): Array<string> {
	return Object.entries(COMMAND_MAP)
		.filter(([, entry]) => loads_environment_file(entry))
		.map(([name]) => name)
		.toSorted(by_name)
}

function listed_commands(text: string): Array<string> {
	const [, after_start = ''] = text.split(LIST_START)
	const [list = ''] = after_start.split(LIST_END)

	return document_scan.command_references(list).toSorted(by_name)
}

describe('the commands that load .env', () => {
	it('are exactly the ones the reference lists', () => {
		expect(listed_commands(read_document(REFERENCE))).toStrictEqual(loading_commands())
	})

	it('are each listed once', () => {
		const listed = listed_commands(read_document(REFERENCE))

		expect(listed).toStrictEqual([...new Set(listed)])
	})

	// The comparison is only worth keeping if each side sees what it should and nothing else.
	it('reads the list and skips the commands named after it', () => {
		const text = `${LIST_START}: \`josh notify\`. ${LIST_END} — \`josh gate\`.`

		expect(listed_commands(text)).toStrictEqual(['notify'])
	})

	it('reads a loader call, direct or through a hook wrapper', () => {
		expect(calls_loader('josh_environment_file.load_environment_file()')).toBe(true)
		expect(calls_loader('hook_decision.respond_from_stdin(COMMAND, respond)')).toBe(true)
	})

	it('skips a loader named without being called', () => {
		expect(calls_loader('const { load_environment_file } = hook_decision // `.env`')).toBe(false)
	})
})
