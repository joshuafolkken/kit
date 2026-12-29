import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { write_file } from '#tools/test/write-file'
import { describe, expect, it } from 'vitest'
import { plain_config_file } from './plain-config-file.js'

const FIRST_NAME = 'eslint.config.js'
const LATER_NAMES = ['eslint.config.mjs', 'eslint.config.cjs']
const make_directory = temporary_directory('suite')

function located_in(...names: ReadonlyArray<string>): string | undefined {
	const directory = make_directory('plain-config-file-')
	for (const name of names) write_file(directory, name, '')
	const file = plain_config_file.locate(directory)

	return file === undefined ? undefined : path.relative(directory, file)
}

describe('plain_config_file.locate', () => {
	it('takes the first name in ESLint’s lookup order', () => {
		expect(located_in(...LATER_NAMES, FIRST_NAME)).toBe(FIRST_NAME)
	})

	it.each(LATER_NAMES)('finds %s alone', (name) => {
		expect(located_in(name)).toBe(name)
	})

	it('finds nothing for a TypeScript config or a nested one', () => {
		expect(located_in('eslint.config.ts')).toBeUndefined()
		expect(located_in(`packages/app/${FIRST_NAME}`)).toBeUndefined()
	})
})
