import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Controls } from './run-board-keys'
import type { BoardPorts } from './run-board-state'
import type { Page } from './run-board-web-ports'
import { run_board_wire_message } from './run-board-wire-message'

// The page's keys and buttons while the board waits for its kept sounds: held, then worked in order as
// the board starts. The database never opens here, so the board starts once the wait is over.

const SOUNDS_WAIT_MS = 1500
const OPEN = 1

type Typed = (chunk: string) => void
type Listener = (event: { data: string }) => void

const { worked, typing, hellos, watch } = vi.hoisted(() => ({
	worked: [] as Array<string>,
	typing: [] as Array<(chunk: string) => void>,
	hellos: [] as Array<(event: { data: string }) => void>,
	watch: vi.fn(),
}))

vi.mock('./run-board-live', () => ({ run_board_live: { entered: vi.fn(), watch } }))
vi.mock('./run-board-web-sound-store', () => ({
	run_board_sound_store: {
		open: async () => {
			await new Promise(() => undefined)
		},
		prune: vi.fn(),
	},
}))

class StubSocket {
	static readonly OPEN = OPEN
	readyState = OPEN

	addEventListener(name: string, listener: Listener): void {
		if (name === 'message') hellos.push(listener)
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
	notice: () => undefined,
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

// The board as it starts: its keys and buttons taken, then drawing with no end.
async function watched(ports: BoardPorts): Promise<void> {
	buttons_taken(ports.keys?.controls)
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

// The server's hello, which starts the board.
function greeted(): void {
	const launch = { theme: '', icons: undefined, sound: false, folded: [] }
	const { HELLO_KIND, WIRE_VERSION } = run_board_wire_message
	const hello = { type: HELLO_KIND, version: WIRE_VERSION, seq: 0, launch }

	for (const hear of hellos) hear({ data: JSON.stringify(hello) })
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
