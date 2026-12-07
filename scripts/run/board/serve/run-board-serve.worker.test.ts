import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { run_board_web_asset } from '#scripts/run/board/web/run-board-web-asset'
import { afterEach, describe, expect, it } from 'vitest'
import { run_board_serve } from './run-board-serve'
import { run_board_serve_host } from './run-board-serve-host'

// The sound worker as a served board answers it (`run-board-serve-bundle.ts` → `worker_of`): under a
// name carrying its digest, kept as the bundle is, and named on the page, which starts it once the
// board is drawn; where none is built the page names none, and every sound it asks for fails.

const HOST = '127.0.0.1:7373'
const ALLOWED = run_board_serve_host.allowed_of({ port: 7373, host: '127.0.0.1', allow_hosts: [] })
const KEPT = 'public, max-age=31536000, immutable'
const WORKER_PATH = /worker_url: "(?<path>\/run-board-web-sound-worker\.[\da-f]{12}\.js)"/u
const WORKER_BODY = 'self.postMessage({ loaded_ms: 0 })'
const made: Array<string> = []

type Reply = Awaited<ReturnType<typeof run_board_serve.request_reply>>

async function reply_to(url: string): Promise<Reply> {
	const request = new IncomingMessage(new Socket())

	request.headers = { host: HOST }
	request.url = url

	return await run_board_serve.request_reply(request, ALLOWED)
}

// The server reading a directory where the bundle is built, and the worker where `has_worker`.
async function served(has_worker: boolean): Promise<string> {
	const directory = await mkdtemp(path.join(tmpdir(), 'board-serve-worker-'))

	made.push(directory)
	await writeFile(path.join(directory, run_board_web_asset.BUNDLE_FILE), 'void 0')

	if (has_worker) {
		await writeFile(path.join(directory, run_board_web_asset.WORKER_FILE), WORKER_BODY)
	}

	await run_board_serve.bundled([pathToFileURL(`${directory}/`)])

	const page = await reply_to('/')

	return String(page.body)
}

afterEach(async () => {
	await Promise.all(
		made.splice(0).map(async (directory) => await rm(directory, { recursive: true })),
	)
})

describe('run_board_serve — the sound worker', () => {
	it('names the worker on the page and answers it as a script kept for good', async () => {
		const page = await served(true)
		const worker_path = WORKER_PATH.exec(page)?.groups?.['path'] ?? ''
		const reply = await reply_to(worker_path)

		expect(worker_path).not.toBe('')
		expect(reply).toMatchObject({
			status: 200,
			type: 'text/javascript; charset=utf-8',
			cache: KEPT,
		})
		expect(String(reply.body)).toBe(WORKER_BODY)
	})

	it('names no worker where none is built', async () => {
		const page = await served(false)

		expect(page).toContain('worker_url: undefined,')
		expect(page).not.toMatch(WORKER_PATH)
	})
})
