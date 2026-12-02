import type { IUnicodeVersionProvider } from '@xterm/xterm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { run_board_live } from './run-board-live'
import { run_board_preparing } from './run-board-preparing'
import { run_board_screen } from './run-board-screen'
import type { Page } from './run-board-web-ports'
import { run_board_web_widths } from './run-board-web-widths'
import { run_board_wire_message } from './run-board-wire-message'

// joshuafolkken/kit#9182: the browser bundle's entry — its socket says `draw` as it opens and nothing
// else, and a hello of another wire version stops the page with the reload notice and opens no socket
// again. The entry keeps one page per load, so the suite drives one page through in order.

const OPEN = 1
const CLOSED = 3
const RETRY_MS = 1000
const OUTDATED = 'run:board was updated: reload the page to draw it'

type Listener = (event: { data?: unknown }) => void

const sockets: Array<StubSocket> = []
// The width table the page's terminal lays its cells out by as each socket is made, and the
// providers registered with it.
const versions_at_connect: Array<string> = []
const providers: Array<IUnicodeVersionProvider> = []
const unicode: Page['terminal']['unicode'] = {
	activeVersion: '6',
	register: (provider) => {
		providers.push(provider)
	},
}

class StubSocket {
	static readonly OPEN = OPEN
	readyState = OPEN
	readonly sent: Array<string> = []
	readonly listeners = new Map<string, Array<Listener>>()

	constructor() {
		sockets.push(this)
		versions_at_connect.push(unicode.activeVersion)
	}

	send(text: string): void {
		this.sent.push(text)
	}

	close(): void {
		this.readyState = CLOSED
	}

	addEventListener(name: string, listener: Listener): void {
		this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener])
	}

	emit(name: string, event: { data?: unknown } = {}): void {
		const heard = this.listeners.get(name) ?? []

		for (const listener of heard) listener(event)
	}
}

interface Entry {
	start: (page: Page) => void
}

const stopped: Array<string> = []
// What the page's terminal was written, in order.
const written: Array<string> = []
const page: Page = {
	terminal: {
		cols: 80,
		rows: 24,
		write: (data) => {
			written.push(data)
		},
		onData: () => undefined,
		onBinary: () => undefined,
		unicode,
	},
	socket_url: 'wss://stub',
	store: { key: 'josh-run-board', version: 1 },
	notice: () => undefined,
	stopped: (reason) => {
		stopped.push(reason)
	},
	open: () => undefined,
	state: () => undefined,
}

beforeAll(async () => {
	vi.useFakeTimers()
	vi.stubGlobal('WebSocket', StubSocket)
	await import('./run-board-web-main')
	;(Reflect.get(globalThis, 'josh_run_board') as Entry).start(page)
})

afterAll(() => {
	vi.unstubAllGlobals()
	vi.useRealTimers()
})

// joshuafolkken/kit#9216: from the splash passed to the first frame the page reads as the board being
// read, its cursor hidden, whatever the socket does meanwhile.
describe('run_board_web_main before the board starts', () => {
	it('lays the terminal out by the board’s measure before the socket connects', () => {
		const { PROVIDER } = run_board_web_widths

		expect(providers).toStrictEqual([PROVIDER])
		expect(versions_at_connect).toStrictEqual([PROVIDER.version])
	})

	// In the look the board draws in with no theme kept: the base theme's, as its own box is
	// (`run-board-live-loading.test.ts`).
	it('takes the screen under the loading box as it starts, before any socket message', () => {
		const looked: Array<string> = []
		const size = { columns: 80, rows: 24 }
		const plain = run_board_preparing.text_of(size, run_board_preparing.LOADING)
		const ports = run_board_live.run_themed(
			{
				write: (bytes: string) => {
					looked.push(bytes)
				},
			},
			undefined,
		)

		ports.write(plain)

		expect(written).toStrictEqual([run_board_screen.screen_of('live').enter, looked[0]])
		expect(looked[0]).not.toBe(plain)
	})

	it('keeps the box, writing nothing more, over a tunnel-length wait and a socket opened again', async () => {
		const before = [...written]

		await vi.advanceTimersByTimeAsync(RETRY_MS)
		sockets.at(-1)?.emit('close')
		await vi.advanceTimersByTimeAsync(RETRY_MS + RETRY_MS)

		expect(sockets).toHaveLength(2)
		expect(written).toStrictEqual(before)
	})
})

describe('run_board_web_main', () => {
	it('says draw as the socket opens, and nothing else', () => {
		const socket = sockets.at(-1)

		socket?.emit('open')

		expect(socket?.sent).toStrictEqual([JSON.stringify({ type: run_board_wire_message.DRAW_KIND })])
	})

	it('stops the page with the reload notice on a hello of another wire version', async () => {
		const socket = sockets.at(-1)
		const hello = {
			type: 'hello',
			version: run_board_wire_message.WIRE_VERSION - 1,
			seq: 0,
			launch: {},
		}

		socket?.emit('message', { data: JSON.stringify(hello) })
		socket?.emit('close')
		await vi.advanceTimersByTimeAsync(RETRY_MS + RETRY_MS)

		expect(stopped).toStrictEqual([OUTDATED])
		expect(socket?.readyState).toBe(CLOSED)
		expect(sockets).toHaveLength(2)
	})
})
