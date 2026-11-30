import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { run_board_serve_bundle } from './run-board-serve-bundle'

// joshuafolkken/kit#9182: the board's browser bundle as a served board answers it — read from the first
// place it is built, under a name that carries a digest of its text — and, where none is built, a path
// nothing is served on.

const NAMED = /^\/run-board-web\.[\da-f]{12}\.js$/u
const BODY = 'console.log(1)'
const made: Array<string> = []

afterEach(async () => {
	await Promise.all(
		made.splice(0).map(async (directory) => {
			await rm(directory, { recursive: true })
		}),
	)
})

// A bundle file of `text` in a directory of its own, and a place beside it where none is.
async function built(text: string): Promise<{ bundle: URL; missing: URL }> {
	const directory = await mkdtemp(path.join(tmpdir(), 'board-bundle-'))
	const file = path.join(directory, 'run-board-web.js')

	made.push(directory)
	await writeFile(file, text)

	return { bundle: pathToFileURL(file), missing: pathToFileURL(path.join(directory, 'none.js')) }
}

describe('run_board_serve_bundle', () => {
	it('answers the first bundle built under a name carrying its digest', async () => {
		const { bundle, missing } = await built(BODY)
		const answered = await run_board_serve_bundle.bundle_of([missing, bundle])

		expect(answered?.path).toMatch(NAMED)
		expect(answered?.body.toString()).toBe(BODY)
	})

	it('answers another name for another bundle', async () => {
		const [one, other] = await Promise.all([built('one'), built('other')])
		const first = await run_board_serve_bundle.bundle_of([one.bundle])
		const second = await run_board_serve_bundle.bundle_of([other.bundle])

		expect(first?.path).not.toBe(second?.path)
	})

	it('answers none where no bundle is built, and a page loads a path nothing is served on', async () => {
		const { missing } = await built('')

		expect(await run_board_serve_bundle.bundle_of([missing])).toBeUndefined()
		expect(run_board_serve_bundle.NO_BUNDLE).not.toMatch(NAMED)
	})
})
