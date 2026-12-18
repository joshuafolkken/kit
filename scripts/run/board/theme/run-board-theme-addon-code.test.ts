import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { run_board_theme_addon_fixture } from './addon/run-board-theme-addon-fixture'
import { run_board_theme_addon_code } from './run-board-theme-addon-code'

// An installed add-on's code digest: the text of the file it is imported from, hashed without its path,
// attached to a copy of the add-on.

const { digest_of, with_code } = run_board_theme_addon_code
const { ADDON } = run_board_theme_addon_fixture
const made: Array<string> = []
const CODE = 'export const ADDON = {}\n'

afterEach(async () => {
	await Promise.all(
		made.splice(0).map(async (directory) => rm(directory, { recursive: true, force: true })),
	)
})

async function code_file(text: string): Promise<string> {
	const directory = await mkdtemp(path.join(tmpdir(), 'addon-code-'))
	const file = path.join(directory, 'index.js')

	made.push(directory)
	await writeFile(file, text)

	return file
}

describe('run_board_theme_addon_code.digest_of', () => {
	it('names the same code text alike wherever it lies', async () => {
		const first = await code_file(CODE)
		const second = await code_file(CODE)

		expect(digest_of(first)).toBe(digest_of(second))
	})

	it('names changed code text apart', async () => {
		const first = await code_file(CODE)
		const second = await code_file('export const ADDON = { changed: true }\n')

		expect(digest_of(first)).not.toBe(digest_of(second))
	})
})

describe('run_board_theme_addon_code.with_code', () => {
	it('attaches the file’s digest to a copy, the add-on left as it is', async () => {
		const file = await code_file(CODE)
		const installed = with_code(ADDON, file)

		expect(installed).toStrictEqual({ ...ADDON, code_digest: digest_of(file) })
		expect(ADDON).not.toHaveProperty('code_digest')
	})
})
