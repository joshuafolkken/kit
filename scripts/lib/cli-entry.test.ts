import { realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it } from 'vitest'
import { cli_entry } from './cli-entry'

const NODE = '/usr/bin/node'
const SCRIPT = '/repo/scripts/run/x/run-x-cli.ts'
const OTHER = '/repo/scripts/run/y/run-y-cli.ts'
const ISSUE = '9557'
const FLAG = '--json'
const SAVED_ARGV = process.argv

const create_directory = temporary_directory()

function linked_script(): { real: string; link: string } {
	const directory = realpathSync(create_directory('cli-entry-'))
	const real = path.join(directory, 'real.js')
	const link = path.join(directory, 'link.js')

	writeFileSync(real, '')
	symlinkSync(real, link)

	return { real, link }
}

afterEach(() => {
	process.argv = SAVED_ARGV
})

describe('cli_entry.is_main', () => {
	it('answers true when the script path is the module', () => {
		process.argv = [NODE, SCRIPT, ISSUE]

		expect(cli_entry.is_main(pathToFileURL(SCRIPT).href)).toBe(true)
	})

	it('answers false for another module', () => {
		process.argv = [NODE, SCRIPT, ISSUE]

		expect(cli_entry.is_main(pathToFileURL(OTHER).href)).toBe(false)
	})

	it('answers true when the script path is a symlink to the module', () => {
		const { real, link } = linked_script()

		process.argv = [NODE, link]

		expect(cli_entry.is_main(pathToFileURL(real).href)).toBe(true)
	})

	it('answers false for a symlink to another module', () => {
		const { link } = linked_script()

		process.argv = [NODE, link]

		expect(cli_entry.is_main(pathToFileURL(OTHER).href)).toBe(false)
	})

	it('answers false when node ran no script', () => {
		process.argv = [NODE]

		expect(cli_entry.is_main(pathToFileURL(SCRIPT).href)).toBe(false)
	})
})

describe('cli_entry.command_arguments', () => {
	it('drops node and the script path', () => {
		process.argv = [NODE, SCRIPT, ISSUE, FLAG]

		expect(cli_entry.command_arguments()).toEqual([ISSUE, FLAG])
	})

	it('answers an empty list when no argument was given', () => {
		process.argv = [NODE, SCRIPT]

		expect(cli_entry.command_arguments()).toEqual([])
	})
})

describe('cli_entry.invocation', () => {
	it('keeps the script path and its arguments', () => {
		process.argv = [NODE, SCRIPT, ISSUE, FLAG]

		expect(cli_entry.invocation()).toEqual([SCRIPT, ISSUE, FLAG])
	})
})
