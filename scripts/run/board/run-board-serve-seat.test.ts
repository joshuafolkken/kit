import { describe, expect, it } from 'vitest'
import type { WebSocket } from 'ws'
import { run_board_serve_seat } from './run-board-serve-seat'
import type { Viewer, Wired } from './run-board-serve-wire'

// joshuafolkken/kit#9182: a browser's socket at a served board — a `draw` joins it to the rounds, a
// ping is answered with the time it carried, anything else is dropped, and a close or an error leaves.

const OPEN = 1
const CLOSED = 3
const PING_AT = 1234

// A socket that records what it was sent, its events raised by hand.
class StubSocket {
	readonly OPEN = OPEN
	readyState = OPEN
	readonly sent: Array<string> = []
	// The write callbacks of texts sent, run by hand as the socket writes them.
	readonly writes: Array<() => void> = []
	readonly listeners = new Map<string, Array<(value?: unknown) => void>>()

	send(text: string, written?: () => void): void {
		this.sent.push(text)
		if (written !== undefined) this.writes.push(written)
	}

	on(name: string, listener: (value?: unknown) => void): void {
		this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener])
	}

	emit(name: string, value?: unknown): void {
		const listening = this.listeners.get(name) ?? []

		for (const listener of listening) listener(value)
	}
}

interface Calls {
	joined: Array<Viewer>
	left: Array<Viewer>
}

function wired_of(calls: Calls): Wired {
	return {
		join: (viewer) => {
			calls.joined.push(viewer)
		},
		leave: (viewer) => {
			calls.left.push(viewer)
		},
		round: () => undefined,
		stop: async () => {
			// the seat never stops the wire
		},
	}
}

function seated(): { socket: StubSocket; calls: Calls } {
	const socket = new StubSocket()
	const calls: Calls = { joined: [], left: [] }

	run_board_serve_seat.seat(wired_of(calls), socket as unknown as WebSocket)

	return { socket, calls }
}

function said(socket: StubSocket, value: unknown): void {
	socket.emit('message', Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)))
}

// The send is never awaited: text a slow socket has not taken yet holds up no other viewer.
describe('run_board_serve_seat — a socket that does not keep up', () => {
	it('hands a round to the next viewer past a slow socket and a closed one', () => {
		const [slow, closed, reading] = [seated(), seated(), seated()]

		Object.assign(slow.socket, { bufferedAmount: Number.MAX_SAFE_INTEGER })
		closed.socket.readyState = CLOSED

		for (const { socket, calls } of [slow, closed, reading]) {
			said(socket, { type: 'draw' })
			calls.joined[0]?.send('round')
		}

		expect(reading.socket.sent).toStrictEqual(['round'])
		expect(closed.socket.sent).toStrictEqual([])
	})
})

describe('run_board_serve_seat', () => {
	it('joins the socket to the rounds when it says draw', () => {
		const { socket, calls } = seated()

		said(socket, { type: 'draw' })

		expect(calls.joined).toHaveLength(1)
	})

	it('answers a ping at once with the time it carried, joining nothing', () => {
		const { socket, calls } = seated()

		said(socket, { type: 'ping', at: PING_AT })

		expect(socket.sent).toStrictEqual([JSON.stringify({ type: 'pong', at: PING_AT })])
		expect(calls.joined).toStrictEqual([])
	})

	it('drops a setting or a text that is not a message', () => {
		const { socket, calls } = seated()

		said(socket, { type: 'params', theme: 'wopr' })
		said(socket, 'not json')

		expect(socket.sent).toStrictEqual([])
		expect(calls.joined).toStrictEqual([])
	})

	it('leaves on close and on error, and sends nothing to a socket no longer open', () => {
		const { socket, calls } = seated()

		said(socket, { type: 'draw' })
		socket.emit('close')
		socket.emit('error', new Error('reset'))
		socket.readyState = CLOSED
		calls.joined[0]?.send('late')

		expect(calls.left).toHaveLength(['close', 'error'].length)
		expect(socket.sent).toStrictEqual([])
	})
})

// joshuafolkken/kit#9341: a stopping server's last text is waited for until the socket has written it.
describe('run_board_serve_seat — send_last', () => {
	it('resolves only once the socket has written the text', async () => {
		const { socket, calls } = seated()
		let is_resolved = false

		said(socket, { type: 'draw' })
		const sending = (async (): Promise<void> => {
			await calls.joined[0]?.send_last('stop')
			is_resolved = true
		})()

		await Promise.resolve()
		expect(socket.sent).toStrictEqual(['stop'])
		expect(is_resolved).toBe(false)
		for (const written of socket.writes) written()
		await sending
		expect(is_resolved).toBe(true)
	})

	it('sends nothing to a socket no longer open, and resolves at once', async () => {
		const { socket, calls } = seated()

		said(socket, { type: 'draw' })
		socket.readyState = CLOSED
		await calls.joined[0]?.send_last('stop')

		expect(socket.sent).toStrictEqual([])
	})
})
