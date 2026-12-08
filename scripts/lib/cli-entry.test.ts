import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { cli_entry } from './cli-entry'

const NODE = '/usr/bin/node'
const SCRIPT = '/repo/scripts/run/x/run-x-cli.ts'
const OTHER = '/repo/scripts/run/y/run-y-cli.ts'
const ISSUE = '9557'
const FLAG = '--json'
const SAVED_ARGV = process.argv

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
