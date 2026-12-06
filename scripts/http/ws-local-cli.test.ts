import type { AddressInfo } from 'node:net'
import { ws_local_cli } from '#scripts/http/ws-local-cli'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WebSocketServer, type WebSocket } from 'ws'

interface Board {
	readonly server: WebSocketServer
	readonly url: string
	readonly received: Array<string>
	readonly origins: Array<string>
}

const LONG_TEXT_LENGTH = 4000
const LONG_MESSAGE_COUNT = 5
const SHORT_SECONDS = '0.2'
const SLOW_MS = 2000
const boards: Array<WebSocketServer> = []
const PAGE_URL = 'http://127.0.0.1:7373/'
const OFF_MACHINE_URL = 'http://board.example:7373/'
const info_lines: Array<string> = []
const error_lines: Array<string> = []

async function start_board(on_draw: (socket: WebSocket) => void): Promise<Board> {
	const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
	const received: Array<string> = []
	const origins: Array<string> = []

	boards.push(server)
	server.on('connection', (socket, request) => {
		origins.push(request.headers.origin ?? '')
		socket.on('message', (data) => {
			received.push(String(data))
			if (String(data) === ws_local_cli.DRAW_MESSAGE) on_draw(socket)
		})
	})
	await new Promise((resolve) => server.once('listening', resolve))

	const { port } = server.address() as AddressInfo

	return { server, url: `http://127.0.0.1:${String(port)}/`, received, origins }
}

function send_all(socket: WebSocket, messages: ReadonlyArray<unknown>): void {
	for (const message of messages) socket.send(JSON.stringify(message))
	socket.close()
}

beforeEach(() => {
	info_lines.length = 0
	error_lines.length = 0
	vi.spyOn(console, 'info').mockImplementation((line: string) => {
		info_lines.push(line)
	})
	vi.spyOn(console, 'error').mockImplementation((line: string) => {
		error_lines.push(line)
	})
})

afterEach(() => {
	vi.restoreAllMocks()
	for (const server of boards.splice(0)) server.close()
})

describe('ws_local_cli.run — refusals', () => {
	it.each([
		['another host', [OFF_MACHINE_URL]],
		['a ws:// URL', [PAGE_URL.replace('http:', 'ws:')]],
		['no URL', []],
		['seconds past the cap', [PAGE_URL, '--seconds', '61']],
		['an unknown option', [PAGE_URL, '--send', 'x']],
	])('refuses %s before connecting', async (_label, argv) => {
		await expect(ws_local_cli.run(argv)).resolves.toBe(1)
		expect(error_lines.join('\n')).toContain('Usage: josh ws:local')
		expect(info_lines).toStrictEqual([])
	})

	it('ends non-zero with the reason when nothing listens', async () => {
		const board = await start_board(() => undefined)

		await new Promise((resolve) => board.server.close(resolve))
		await expect(ws_local_cli.run([board.url])).resolves.toBe(1)
		expect(error_lines.join('\n')).toContain('ECONNREFUSED')
	})
})

describe('ws_local_cli.run — reading a board', () => {
	it('sends only draw with the page Origin and prints each message in order', async () => {
		const board = await start_board((socket) => {
			send_all(socket, [
				{ type: 'hello', version: 1, rows: [] },
				{ seq: 2, rows: [] },
			])
		})

		await expect(ws_local_cli.run([board.url])).resolves.toBe(0)
		expect(board.received).toStrictEqual([ws_local_cli.DRAW_MESSAGE])
		expect(board.origins).toStrictEqual([board.url.slice(0, -1)])
		expect(info_lines[1]).toMatch(/^\[1\] \+\d+ms \d+ bytes · hello · keys: type,version,rows$/u)
		expect(info_lines[2]).toMatch(/^\[2\] \+\d+ms \d+ bytes · change seq 2 · keys: seq,rows$/u)
		expect(info_lines.at(-1)).toMatch(/^2 messages in \d+ms$/u)
	})
})

describe('ws_local_cli.run — bodies and bounds', () => {
	it('prints a body only for the keys asked for', async () => {
		const board = await start_board((socket) => {
			send_all(socket, [{ type: 'hello', a: 1, b: 'x' }])
		})

		await expect(ws_local_cli.run([board.url, '--keys', 'b,missing'])).resolves.toBe(0)
		expect(info_lines).toContain('  b: "x"')
		expect(info_lines.some((line) => line.startsWith('  a:'))).toBe(false)
	})

	it('keeps the printed lines under the output budget', async () => {
		const long = { seq: 1, big: 'x'.repeat(LONG_TEXT_LENGTH) }
		const board = await start_board((socket) => {
			send_all(
				socket,
				Array.from({ length: LONG_MESSAGE_COUNT }, () => long),
			)
		})

		await expect(ws_local_cli.run([board.url, '--keys', 'big'])).resolves.toBe(0)

		const printed = info_lines.slice(0, -1).join('\n').length

		expect(printed).toBeLessThanOrEqual(ws_local_cli.OUTPUT_BUDGET)
		expect(info_lines.at(-1)).toContain('not printed')
	})

	it('stops after the given seconds while the server stays open', async () => {
		const board = await start_board(() => undefined)
		const started = Date.now()

		await expect(ws_local_cli.run([board.url, '--seconds', SHORT_SECONDS])).resolves.toBe(0)
		expect(Date.now() - started).toBeLessThan(SLOW_MS)
		expect(info_lines).toContain(`stopped after ${SHORT_SECONDS}s`)
	})
})

describe('ws_local_cli.main — sets the exit code', () => {
	afterEach(() => {
		process.exitCode = undefined
	})

	it('sets 1 for a refused URL and 0 for a board that answers', async () => {
		await ws_local_cli.main([OFF_MACHINE_URL])
		expect(process.exitCode).toBe(1)

		const board = await start_board((socket) => {
			send_all(socket, [{ type: 'hello' }])
		})

		await ws_local_cli.main([board.url])
		expect(process.exitCode).toBe(0)
	})
})
