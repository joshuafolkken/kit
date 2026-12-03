import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Installed, Manifest } from './notices-graph'

// One package's notice: what its manifest says of it, then each license or notice file it ships,
// reproduced as found — only line endings are made `\n` and trailing blank space dropped, so a
// checkout's line-ending setting cannot change the file.

// A license, licence, copying or notice file, with or without a suffix — `LICENSE`, `LICENSE.md`,
// `LICENSE-MIT`, `NOTICE`, `ThirdPartyNoticeText.txt` — and never a module that happens to be named so.
const NOTICE_FILE = /^(?:license|licence|copying|notice)(?:[-._][\w.-]*)?$|notice\w*\.(?:txt|md)$/iu
const CODE_FILE = /\.(?:[cm]?[jt]s|json|map)$/iu
const SORT_LOCALE = 'en'
const RULE_WIDTH = 80
const RULE = '-'.repeat(RULE_WIDTH)
const NO_TEXT =
	'No license text was found in the package; its package.json declares the license above.'
const NO_FIELD = 'UNKNOWN (the package.json declares no license)'

function is_notice_file(name: string): boolean {
	return NOTICE_FILE.test(name) && !CODE_FILE.test(name)
}

// The package's license and notice files, sorted under one fixed locale whatever the machine's.
function notice_files(directory: string): Array<string> {
	return readdirSync(directory, { withFileTypes: true })
		.filter((entry) => entry.isFile() && is_notice_file(entry.name))
		.map((entry) => entry.name)
		.toSorted((left, right) => left.localeCompare(right, SORT_LOCALE))
}

// The `license` field as written; the retired `licenses` array's types joined as listed.
function license_of(manifest: Manifest): string {
	const { license, licenses } = manifest

	if (typeof license === 'string') return license
	if (license !== undefined) return license.type

	return licenses === undefined ? NO_FIELD : licenses.map((entry) => entry.type).join(', ')
}

function repository_of(manifest: Manifest): string | undefined {
	const { repository } = manifest

	return typeof repository === 'string' ? repository : repository?.url
}

function header_lines(manifest: Manifest, reasons: ReadonlyArray<string>): Array<string> {
	const repository = repository_of(manifest)
	const optional = [
		...(repository === undefined ? [] : [`Repository: ${repository}`]),
		...(manifest.homepage === undefined ? [] : [`Homepage: ${manifest.homepage}`]),
	]

	return [
		`${manifest.name}@${manifest.version}`,
		`License: ${license_of(manifest)}`,
		...optional,
		`Listed as: ${reasons.join('; ')}`,
	]
}

function file_text(directory: string, name: string): string {
	const text = readFileSync(path.join(directory, name), 'utf8')

	return text.replaceAll('\r\n', '\n').trimEnd()
}

function text_blocks(found: Installed): Array<string> {
	const files = notice_files(found.directory)

	if (files.length === 0) return [NO_TEXT]

	return files.map((name) => `[${name}]\n\n${file_text(found.directory, name)}`)
}

// The entry's text, without the separator that opens it.
function render(found: Installed, reasons: ReadonlyArray<string>): string {
	return [...header_lines(found.manifest, reasons), RULE, text_blocks(found).join('\n\n')].join(
		'\n',
	)
}

function has_text(found: Installed): boolean {
	return notice_files(found.directory).length > 0
}

const notices_entry = { has_text, license_of, notice_files, render }

export { notices_entry }
