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
const BUNDLE_FILE = 'run-board-web.js'
const made: Array<string> = []

afterEach(async () => {
	await Promise.all(
		made.splice(0).map(async (directory) => {
			await rm(directory, { recursive: true })
		}),
	)
})

// A directory holding a bundle file of `text`, and a directory beside it where none is.
async function built(text: string): Promise<{ bundle: URL; missing: URL }> {
	const directory = await mkdtemp(path.join(tmpdir(), 'board-bundle-'))

	made.push(directory)
	await writeFile(path.join(directory, BUNDLE_FILE), text)

	return {
		bundle: pathToFileURL(`${directory}/`),
		missing: pathToFileURL(`${path.join(directory, 'none')}/`),
	}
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

	it('answers the sound worker under its own digested name, none where it is not built', async () => {
		const { bundle, missing } = await built(BODY)
		const worker = await run_board_serve_bundle.worker_of([bundle])

		expect(worker).toBeUndefined()
		await writeFile(new URL('run-board-web-sound-worker.js', bundle), BODY)

		const answered = await run_board_serve_bundle.worker_of([missing, bundle])

		expect(answered?.path).toMatch(/^\/run-board-web-sound-worker\.[\da-f]{12}\.js$/u)
	})

	it('reads another built file from the first directory that has it', async () => {
		const { bundle, missing } = await built(BODY)

		const read = await run_board_serve_bundle.built_of(BUNDLE_FILE, [missing, bundle])

		expect(read?.toString()).toBe(BODY)
		expect(await run_board_serve_bundle.built_of('none.png', [bundle])).toBeUndefined()
	})
})
