#!/usr/bin/env tsx
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cli_entry } from '#scripts/lib/cli-entry'
import { file_reader } from '#scripts/lib/read-file'
import { notices, type Listing } from './notices'
import { notices_browser } from './notices-browser'
import { notices_entry } from './notices-entry'

// `josh notices` — write `THIRD-PARTY-NOTICES` at the repository root from the installed packages, or
// with `--check` write nothing and fail when the committed file is not what it would write.

const CHECK_FLAG = '--check'
const ARGV_OFFSET = 2
const REPOSITORY_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

function notices_path(root_directory: string): string {
	return path.join(root_directory, notices.NOTICES_FILE)
}

// The totals, and every package that ships no license text, named so a reader can look.
function summary(listing: Listing): string {
	const without_text = listing.entries
		.filter((entry) => !notices_entry.has_text(entry.found))
		.map(
			(entry) => `  no license text: ${entry.found.manifest.name}@${entry.found.manifest.version}`,
		)

	const packages = String(listing.entries.length)
	const platform = String(listing.platform.length)

	return [
		`${notices.NOTICES_FILE}: ${packages} packages, ${platform} platform-specific`,
		...without_text,
	].join('\n')
}

function check(root_directory: string, text: string): number {
	if (file_reader.read_file_or_empty(notices_path(root_directory)) === text) return 0
	console.error(
		`${notices.NOTICES_FILE} does not match the installed packages — run \`pnpm josh notices\` and commit it`,
	)

	return 1
}

// The installed files the board's browser bundle reads under `root_directory` (`notices-browser.ts`).
type BundleInputs = (root_directory: string) => Promise<ReadonlyArray<string>>

async function main(
	argv: ReadonlyArray<string> = process.argv.slice(ARGV_OFFSET),
	root_directory: string = REPOSITORY_ROOT,
	inputs_of: BundleInputs = notices_browser.bundle_inputs,
): Promise<number> {
	const inputs = await inputs_of(root_directory)
	const listing = notices.gather(
		root_directory,
		notices_browser.bundled_keys(root_directory, inputs),
	)
	const text = notices.render(listing)

	if (argv.includes(CHECK_FLAG)) return check(root_directory, text)
	writeFileSync(notices_path(root_directory), text)
	console.info(summary(listing))

	return 0
}

if (cli_entry.is_main(import.meta.url)) process.exitCode = await main()

const notices_cli = { CHECK_FLAG, main }

export { notices_cli }
