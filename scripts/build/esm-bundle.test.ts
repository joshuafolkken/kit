import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it, vi } from 'vitest'
import { esm_bundle } from './esm-bundle'

// The one ESM bundle kit's library builds and `theme:build` share: relative imports inlined, bare ones
// left as imports, and a watch that rebuilds on each change.

const create_directory = temporary_directory()

function make_directory(): string {
	return create_directory('esm-bundle-')
}

const BUILD_TIMEOUT = 30_000
const POLL_MS = 50

function entry_in(directory: string, word: string): string {
	writeFileSync(path.join(directory, 'word.ts'), `export const WORD = '${word}'\n`)
	writeFileSync(
		path.join(directory, 'entry.ts'),
		"import { join } from 'node:path'\nimport { WORD } from './word'\nexport const OUT = join(WORD)\n",
	)

	return path.join(directory, 'entry.ts')
}

async function until_contains(file: string, text: string): Promise<void> {
	await vi.waitFor(
		() => {
			expect(existsSync(file) && readFileSync(file, 'utf8')).toContain(text)
		},
		{ timeout: BUILD_TIMEOUT, interval: POLL_MS },
	)
}

describe('esm_bundle', () => {
	it(
		'inlines the relative import and keeps the bare one',
		async () => {
			const directory = make_directory()
			const outfile = path.join(directory, 'out.js')

			await esm_bundle.bundle(entry_in(directory, 'first'), outfile)
			const text = readFileSync(outfile, 'utf8')

			expect(text).toContain('first')
			expect(text).toMatch(/from ["']node:path["']/u)
		},
		BUILD_TIMEOUT,
	)

	it(
		'rebuilds on a change while watching',
		async () => {
			const directory = make_directory()
			const outfile = path.join(directory, 'out.js')
			const watcher = await esm_bundle.watch(entry_in(directory, 'first'), outfile)

			entry_in(directory, 'second')

			await expect(until_contains(outfile, 'second')).resolves.toBeUndefined()
			await watcher.dispose()
		},
		BUILD_TIMEOUT,
	)
})
