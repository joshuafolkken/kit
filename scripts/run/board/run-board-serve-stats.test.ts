import { describe, expect, it } from 'vitest'
import { run_board_serve_dom_fixture, type StubNode } from './run-board-serve-dom-fixture'
import { run_board_serve_stats } from './run-board-serve-stats'

// joshuafolkken/kit#9182: the lag numbers a served page draws with `?stats` alone — the network's
// ping, the board's answer to a key and the browser's render told apart.

const { STATS_SCRIPT } = run_board_serve_stats
const { run_over } = run_board_serve_dom_fixture
const KEY_TO_MESSAGE_MS = 40
const MESSAGE_TO_RENDER_MS = 10
const PING_MS = 7
const BYTES = 2048

interface Stats {
	attach: (
		terminal: { onRender: (listener: () => void) => void },
		send: (message: unknown) => void,
	) => void
	key: () => void
	message: (bytes: number) => void
	pong: (at: number) => void
	renderer: (name: string) => void
}

interface StatsPage {
	root: StubNode
	stats: Stats | undefined
	clock: { now: number }
	every: Array<() => void>
}

function page_of(search: string): StatsPage {
	const clock = { now: 0 }
	const every: Array<() => void> = []
	const globals = {
		location: { search },
		URLSearchParams,
		performance: { now: () => clock.now },
		setInterval: (tick: () => void) => {
			every.push(tick)
		},
	}
	const { root, value } = run_over('', STATS_SCRIPT, 'board_stats', { globals })

	return { root, stats: value as Stats | undefined, clock, every }
}

interface Attached {
	renders: Array<() => void>
	sent: Array<unknown>
}

// The page attached: the render listener the terminal holds, and the messages the page sends.
function attached(page: StatsPage): Attached {
	const held: Attached = { renders: [], sent: [] }

	page.stats?.attach(
		{
			onRender: (listener) => {
				held.renders.push(listener)
			},
		},
		(message) => {
			held.sent.push(message)
		},
	)

	return held
}

// A key the board answers `KEY_TO_MESSAGE_MS` later, its message rendered `MESSAGE_TO_RENDER_MS` after.
function keyed(page: StatsPage, renders: ReadonlyArray<() => void>): void {
	page.stats?.key()
	page.clock.now = KEY_TO_MESSAGE_MS
	page.stats?.message(BYTES)
	page.clock.now = KEY_TO_MESSAGE_MS + MESSAGE_TO_RENDER_MS
	for (const render of renders) render()
}

function drawn(page: StatsPage): string {
	for (const tick of page.every) tick()

	return page.root.all().find((node) => node.tag === 'pre')?.textContent ?? ''
}

describe('run_board_serve_stats — without `?stats`', () => {
	it('measures and draws nothing', () => {
		const page = page_of('')

		expect(page.stats).toBeUndefined()
		expect(page.root.all().some((node) => node.tag === 'pre')).toBe(false)
	})
})

describe('run_board_serve_stats — with `?stats`', () => {
	it('pings the server each second, sending the time it asked at', () => {
		const page = page_of('?stats')
		const { sent } = attached(page)

		page.clock.now = PING_MS
		drawn(page)

		expect(sent).toEqual([{ type: 'ping', at: PING_MS }])
	})

	it('tells the board’s answer to a key from the browser’s render', () => {
		const page = page_of('?stats')

		keyed(page, attached(page).renders)
		const text = drawn(page)

		expect(text).toContain(`key → message     p50   ${String(KEY_TO_MESSAGE_MS)}`)
		expect(text).toContain(`message → render  p50   ${String(MESSAGE_TO_RENDER_MS)}`)
		expect(text).toContain(
			`key → render      p50   ${String(KEY_TO_MESSAGE_MS + MESSAGE_TO_RENDER_MS)}`,
		)
	})

	it('draws the ping and the renderer the page chose', () => {
		const page = page_of('?stats')

		attached(page)
		page.clock.now = PING_MS
		page.stats?.pong(0)
		page.stats?.renderer('webgl')
		const text = drawn(page)

		expect(text).toContain('renderer          webgl')
		expect(text).toContain(`ping (network)    p50    ${String(PING_MS)}`)
	})
})
