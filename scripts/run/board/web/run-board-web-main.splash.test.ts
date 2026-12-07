import { run_board_wire_fixture } from '#scripts/run/board/wire/run-board-wire-fixture'
import { run_board_wire_message, type Launch } from '#scripts/run/board/wire/run-board-wire-message'
import { run_board_wire_relay, type Sender } from '#scripts/run/board/wire/run-board-wire-relay'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Page, PageStats } from './run-board-web-ports'

// The served page opens its socket and takes the board's rounds while its splash still shows, so the
// click that passes the splash starts the board with no message waited on: nothing is drawn, said on
// the notice bar or started under the splash, and at the click the board starts on the round in hand.

const OPEN = 1
const CLOSED = 3
const RETRY_MS = 1000
const LAUNCH: Launch = { theme: '', icons: undefined, sound: true, folded: [] }

type Listener = (event: { data?: unknown }) => void

const sockets: Array<StubSocket> = []

class StubSocket {
	static readonly OPEN = OPEN
	readyState = OPEN
	readonly sent: Array<string> = []
	readonly listeners = new Map<string, Array<Listener>>()

	constructor() {
		sockets.push(this)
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
	open: (page: Page) => void
	start: (page: Page) => void
}

// What the page was told, in order: its terminal's writes, the notice bar, the buttons' state, and
// the stats' rounds and the board's start.
const told: Array<string> = []

// A port that notes it was called, under `what` and the first value it was handed.
function noting(what: string): (value?: unknown) => void {
	return (value) => {
		told.push(typeof value === 'string' && what !== 'write' ? `${what} ${value}` : what)
	}
}

const stats: PageStats = {
	message: () => undefined,
	round: noting('round'),
	tick: () => undefined,
	pong: () => undefined,
	started: noting('started'),
	key: () => undefined,
	frame: () => undefined,
	// The sound worker's line, given as the page's preparer is offered (`run-board-web-sound-prepare.ts`).
	sound: noting('sound'),
}

const page: Page = {
	terminal: {
		cols: 80,
		rows: 24,
		write: noting('write'),
		onData: () => undefined,
		onBinary: () => undefined,
		unicode: { activeVersion: '6', register: () => undefined },
	},
	socket_url: 'wss://stub',
	store: { key: 'josh-run-board', version: 1 },
	notice: noting('notice'),
	stopped: noting('stopped'),
	open: () => undefined,
	state: noting('state'),
	reload: () => undefined,
	stats,
}

function entry(): Entry {
	return Reflect.get(globalThis, 'josh_run_board') as Entry
}

function last_socket(): StubSocket {
	const socket = sockets.at(-1)

	if (socket === undefined) throw new Error('no socket was opened')

	return socket
}

// The server's hello over the round it last said.
function hello_of(sender: Sender): string {
	const previous = sender.previous === undefined ? undefined : { ...sender.previous }

	return run_board_wire_message.hello_text({ seq: sender.seq, launch: LAUNCH }, previous)
}

// The server's hello, its round the fixture's, and one change after it.
async function server_said(): Promise<{ hello: string; change: string }> {
	const round = await run_board_wire_fixture.framed_round()
	const count = run_board_wire_relay.count_of()
	const sender = run_board_wire_relay.sender_of()
	const project = run_board_wire_fixture.bare

	run_board_wire_relay.change_of(sender, run_board_wire_relay.projected(count, round, project))
	const hello = hello_of(sender)
	const later = { ...round, display: round.display && { ...round.display, cue: 'launch' as const } }
	const change = run_board_wire_relay.change_of(
		sender,
		run_board_wire_relay.projected(count, later, project),
	)

	if (change === undefined) throw new Error('the cue changed nothing')

	return { hello, change }
}

// Read before the clock is faked: the fixture's worker runs on real timers.
const said: { hello: string; change: string } = { hello: '', change: '' }

beforeAll(async () => {
	Object.assign(said, await server_said())
	// Node has no requestAnimationFrame, which the started board's frame clock waits on; the fake
	// timers replace only one that is there.
	vi.stubGlobal('requestAnimationFrame', () => 0)
	vi.useFakeTimers()
	vi.stubGlobal('WebSocket', StubSocket)
	await import('./run-board-web-main')
	entry().open(page)
})

afterAll(() => {
	vi.unstubAllGlobals()
	vi.useRealTimers()
})

describe('run_board_web_main under the splash', () => {
	it('opens the socket and says draw as the page loads, drawing and saying nothing', () => {
		last_socket().emit('open')

		expect(sockets).toHaveLength(1)
		expect(last_socket().sent).toStrictEqual([
			JSON.stringify({ type: run_board_wire_message.DRAW_KIND }),
		])
		expect(told).toStrictEqual([])
	})

	it('keeps a lost socket off the notice bar and opens it again, as a passed splash does', async () => {
		last_socket().emit('close')
		await vi.advanceTimersByTimeAsync(RETRY_MS)
		last_socket().emit('open')

		expect(sockets).toHaveLength(2)
		expect(told).toStrictEqual([])
	})

	it('takes the hello and the changes after it without starting the board', () => {
		last_socket().emit('message', { data: said.hello })
		last_socket().emit('message', { data: said.change })

		expect(told).toStrictEqual(['round', 'round'])
	})
})

describe('run_board_web_main at the click', () => {
	// The page's sound preparer is offered before the board starts, so the start's ask reaches it.
	it('starts the board on the round in hand, with no message waited on', async () => {
		told.length = 0
		entry().start(page)
		await vi.advanceTimersByTimeAsync(0)

		expect(told.slice(0, told.indexOf('started') + 1)).toStrictEqual([
			'write',
			'write',
			'notice none',
			'state',
			'sound',
			'started',
		])
		expect(told).not.toContain('round')
		expect(sockets).toHaveLength(2)
		expect(last_socket().sent).toHaveLength(1)
	})
})
