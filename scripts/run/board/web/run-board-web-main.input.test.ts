import type { Controls } from '#scripts/run/board/run-board-keys'
import type { BoardPorts } from '#scripts/run/board/run-board-state'
import { run_board_wire_message } from '#scripts/run/board/wire/run-board-wire-message'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { NoticeShown, Page } from './run-board-web-ports'

// The page's keys and buttons while the board waits for its kept sounds: held, then worked in order as
// the board starts. The database never opens here, so the board starts once the wait is over.

const SOUNDS_WAIT_MS = 1500
const RETRY_MS = 1000
const OPEN = 1
const CLOSED = 3

// The notices the page showed, the `ended` of each stop the board took, and whether it has an ending.
const notices: Array<NoticeShown> = []
const endings: Array<() => void> = []
const themed = { has_ending: true }

type Typed = (chunk: string) => void
type Listener = (event: { data: string }) => void

const { worked, typing, watch } = vi.hoisted(() => ({
	worked: [] as Array<string>,
	typing: [] as Array<(chunk: string) => void>,
	watch: vi.fn(),
}))

vi.mock('../run-board-live', () => ({ run_board_live: { entered: vi.fn(), watch } }))
vi.mock('./run-board-web-sound-store', () => ({
	run_board_sound_store: {
		open: async () => {
			await new Promise(() => undefined)
		},
		prune: vi.fn(),
	},
}))

// The sockets made, the last one the page's own.
const sockets: Array<StubSocket> = []

class StubSocket {
	static readonly OPEN = OPEN
	readyState = OPEN
	readonly listeners = new Map<string, Array<Listener>>()

	constructor() {
		sockets.push(this)
	}

	send(): void {
		// the server's side is not under test
	}

	close(): void {
		this.readyState = CLOSED
	}

	addEventListener(name: string, listener: Listener): void {
		this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener])
	}

	emit(name: string, text = ''): void {
		const heard = this.listeners.get(name) ?? []

		for (const listener of heard) listener({ data: text })
	}
}

interface Entry {
	start: (page: Page) => void
	press: (message: { type: string }) => void
}

const page: Page = {
	terminal: {
		cols: 80,
		rows: 24,
		write: () => undefined,
		onData: (listener: Typed) => {
			typing.push(listener)
		},
		onBinary: () => undefined,
		unicode: { activeVersion: '6', register: () => undefined },
	},
	socket_url: 'wss://stub',
	store: { key: 'josh-run-board', version: 1 },
	notice: (shown) => {
		notices.push(shown)
	},
	stopped: () => undefined,
	open: () => undefined,
	state: () => undefined,
	reload: () => undefined,
}

// The page's buttons as the board takes them: each press noted by its name.
function buttons_taken(controls: Controls | undefined): void {
	controls?.sound?.(() => {
		worked.push('flip')
	})
	controls?.quit?.(() => {
		worked.push('quit')
	})
}

// The board's stop switch as it hands it over: each stop's `ended` kept, `again` noted.
function stop_taken(controls: Controls | undefined): void {
	controls?.stop?.({
		stop: (ended) => {
			endings.push(ended)

			return themed.has_ending
		},
		again: () => {
			worked.push('again')
		},
	})
}

// The board as it starts: its keys and buttons taken, then drawing with no end.
async function watched(ports: BoardPorts): Promise<void> {
	buttons_taken(ports.keys?.controls)
	stop_taken(ports.keys?.controls)
	ports.keys?.listen((chunk) => {
		worked.push(chunk)
	})
	await new Promise(() => undefined)
}

function entry(): Entry {
	return Reflect.get(globalThis, 'josh_run_board') as Entry
}

function type(chunk: string): void {
	for (const listener of typing) listener(chunk)
}

// The server's hello on the page's socket, which starts the board — or, after a clean stop, says the
// server is back.
function greeted(): void {
	const launch = { theme: '', icons: undefined, sound: false, folded: [] }
	const { HELLO_KIND, WIRE_VERSION } = run_board_wire_message
	const hello = { type: HELLO_KIND, version: WIRE_VERSION, seq: 0, launch }

	sockets.at(-1)?.emit('message', JSON.stringify(hello))
}

// The server's socket closing a kill or a clean stop, and opening again a retry later.
async function closed(): Promise<void> {
	sockets.at(-1)?.emit('close')
	await vi.advanceTimersByTimeAsync(RETRY_MS)
	sockets.at(-1)?.emit('open')
}

// The server's clean stop, its socket closing after it.
async function stopped_server(): Promise<void> {
	sockets.at(-1)?.emit('message', run_board_wire_message.stop_text())
	await closed()
}

function cleared(): void {
	notices.length = 0
	endings.length = 0
	worked.length = 0
}

beforeAll(async () => {
	vi.useFakeTimers()
	vi.stubGlobal('WebSocket', StubSocket)
	watch.mockImplementation(watched)
	await import('./run-board-web-main')
	entry().start(page)
})

afterAll(() => {
	vi.unstubAllGlobals()
	vi.useRealTimers()
})

describe('run_board_web_main input', () => {
	it('holds what is typed and pressed while the board waits, and works it in order', async () => {
		greeted()
		type('a')
		entry().press({ type: 'flip' })
		type('b')
		await vi.advanceTimersByTimeAsync(SOUNDS_WAIT_MS - 1)
		expect(watch).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(1)

		expect(worked).toStrictEqual(['a', 'flip', 'b'])
	})

	it('works each key and button once, at once, after the board has started', () => {
		worked.length = 0
		type('c')
		entry().press({ type: 'flip' })

		expect(worked).toStrictEqual(['c', 'flip'])
	})

	// The power button's press reaches the quit switch the board handed it.
	it('works the power button through the board’s quit switch', () => {
		worked.length = 0
		entry().press({ type: 'quit' })

		expect(worked).toStrictEqual(['quit'])
	})
})

// joshuafolkken/kit#9182: the server's clean stop plays the ending with no alarm, its calm notice shown
// once the ending holds, and the board starts again when the server is back. These follow on from the
// board started above.
describe('run_board_web_main a clean stop', () => {
	it('shows no notice while the ending plays, through the socket closing and opening again', async () => {
		cleared()
		await stopped_server()

		expect(endings).toHaveLength(1)
		expect(notices).toStrictEqual([])
	})

	it('shows the calm notice once the ending holds', () => {
		endings[0]?.()

		expect(notices).toStrictEqual(['stopped'])
	})

	it('hides it and starts the board again when the server is back', () => {
		cleared()
		greeted()

		expect(notices).toStrictEqual(['none'])
		expect(worked).toStrictEqual(['again'])
	})

	it('shows the alarm on a kill after the board started again', async () => {
		cleared()
		await closed()

		expect(notices).toStrictEqual(['lost', 'none'])
	})
})

describe('run_board_web_main a clean stop, cut short', () => {
	it('shows no calm notice when the server is back before the ending holds', async () => {
		cleared()
		await stopped_server()
		greeted()
		endings[0]?.()

		expect(notices).toStrictEqual(['none'])
		expect(worked).toStrictEqual(['again'])
	})

	it('shows the alarm where the board has no ending to play', async () => {
		themed.has_ending = false
		cleared()
		await stopped_server()

		expect(endings).toHaveLength(1)
		expect(notices).toStrictEqual(['lost', 'none'])
	})
})
