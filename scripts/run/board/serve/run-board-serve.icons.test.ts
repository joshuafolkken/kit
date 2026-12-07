import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { run_board_serve } from './run-board-serve'
import { run_board_serve_host } from './run-board-serve-host'
import { run_board_serve_icons } from './run-board-serve-icons'

// joshuafolkken/kit#9349: a served board answers its manifest, favicon and the icons the build drew —
// each under the name its page points at, a digested one kept — and only to a `Host` it answers to.

const { FAVICON_PATH, MANIFEST_PATH } = run_board_serve_icons
const HOST = '127.0.0.1:7373'
const ALLOWED = run_board_serve_host.allowed_of({ port: 7373, host: '127.0.0.1', allow_hosts: [] })
const OK = 200
const FORBIDDEN = 403
const WIDTH_AT = 16
const KEPT = 'public, max-age=31536000, immutable'
const SIZES: ReadonlyMap<string, number> = new Map(
	run_board_serve_icons.ICONS.map((icon) => [icon.stem, icon.size]),
)
const directory = { path: '' }

type Reply = Awaited<ReturnType<typeof run_board_serve.request_reply>>

async function reply_to(url: string, host: string = HOST): Promise<Reply> {
	const request = new IncomingMessage(new Socket())

	request.headers = { host }
	request.url = url

	return await run_board_serve.request_reply(request, ALLOWED)
}

async function written(file: string, contents: Buffer): Promise<void> {
	await writeFile(path.join(directory.path, file), contents)
}

beforeAll(async () => {
	directory.path = await mkdtemp(path.join(tmpdir(), 'board-serve-icons-'))
	const files = run_board_serve_icons.drawn_files()

	await Promise.all(files.map(async ({ file, contents }) => await written(file, contents)))
	await run_board_serve.bundled([pathToFileURL(`${directory.path}/`)])
})

afterAll(async () => {
	await rm(directory.path, { recursive: true })
})

describe('run_board_serve — the installable app', () => {
	it('answers the manifest, kept by no browser', async () => {
		const reply = await reply_to(MANIFEST_PATH)

		expect(reply).toMatchObject({ status: OK, type: 'application/manifest+json' })
		expect(reply.cache).toBe('no-store')
	})

	it('answers every icon the manifest names as the PNG of its size, kept', async () => {
		const manifest = await reply_to(MANIFEST_PATH)
		const { icons } = JSON.parse(String(manifest.body)) as { icons: Array<{ src: string }> }
		const replies = await Promise.all(icons.map(async (icon) => await reply_to(icon.src)))

		expect(icons).toHaveLength(SIZES.size - 1)

		for (const [index, reply] of replies.entries()) {
			const source = icons[index]?.src ?? ''
			const stem = source.slice(1, source.indexOf('.'))

			expect(reply).toMatchObject({ status: OK, type: 'image/png', cache: KEPT })
			expect(Buffer.from(reply.body).readUInt32BE(WIDTH_AT)).toBe(SIZES.get(stem))
		}
	})

	it('answers /favicon.ico as a PNG', async () => {
		expect(await reply_to(FAVICON_PATH)).toMatchObject({ status: OK, type: 'image/png' })
	})

	it.each([MANIFEST_PATH, FAVICON_PATH])(
		'refuses %s to a Host it does not answer to',
		async (url) => {
			const reply = await reply_to(url, 'rebind.attacker:8080')

			expect(reply.status).toBe(FORBIDDEN)
		},
	)
})
