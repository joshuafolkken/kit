import {
	run_board_draw_ask,
	type DrawAnswer,
	type DrawAsk,
} from '#scripts/run/board/run-board-draw-ask'
import type { SectionKey } from '#scripts/run/board/run-board-fit'
import { run_board_fit_scroll } from '#scripts/run/board/run-board-fit-scroll'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import {
	run_board_gather_listen,
	type GatherWorker,
} from '#scripts/run/board/run-board-gather-listen'
import type { BoardGather, BoardPorts, BoardState, Tick } from '#scripts/run/board/run-board-state'
import { run_board_timing_frames } from '#scripts/run/board/run-board-timing-frames'
import type { CueName } from '#scripts/run/board/sound/run-board-sound-cues'
import { run_board_wire_fixture } from '#scripts/run/board/wire/run-board-wire-fixture'
import { describe, expect, it, vi } from 'vitest'
import { run_board_tick } from './run-board-tick'
import { run_board_tick_thread } from './run-board-tick-thread'

// joshuafolkken/kit#9216: a live terminal board's redraw takes the base its worker drew ahead where
// nothing the draw reads moved and the redraw falls in that second; after a fold or a resize it draws
// the new base on its own thread at once, so the base drawn for the old screen never shows; over a round
// with no data it draws here every second. The cue its round decided sounds here, once, whichever path
// draws. A worker that dies fails the redraw waiting on it.

const { LOCAL, START, harness } = run_board_fixture
const { view_of } = run_board_draw_ask
const SECOND_MS = 1000
const INTO_SECOND_MS = 5
const FRAME_MS = 10
const AHEAD_TEXT = 'the base drawn ahead\n'
const SIZE = { rows: 60, columns: 140 }

interface Fake extends GatherWorker {
	asks: Array<DrawAsk>
	emit: (event: string, value?: unknown) => void
}

function fake_worker(): Fake {
	const listeners: Array<[string, (value: unknown) => void]> = []
	const asks: Array<DrawAsk> = []

	return {
		asks,
		on: (event, listener) => {
			listeners.push([event, listener])
		},
		unref: vi.fn(),
		postMessage: (value) => {
			if (run_board_draw_ask.is_ask(value)) asks.push(value)
		},
		emit: (event, value) => {
			for (const [name, listener] of listeners) if (name === event) listener(value)
		},
	}
}

interface Remote {
	board: ReturnType<typeof harness>
	worker: Fake
	ports: BoardPorts
	tick: Tick
	folded: Set<SectionKey>
	pane: { size: typeof SIZE }
	round: { current: BoardGather }
	// A worker started again in place of the last, as the gatherer starts one after a death.
	respawn: () => void
}

// The board's ports over the round, its folds and its pane read off `view`.
function ports_over(
	board: Remote['board'],
	view: Pick<Remote, 'folded' | 'pane' | 'round'>,
): BoardPorts {
	return {
		...board.ports,
		gather: async () => view.round.current,
		size: () => view.pane.size,
		folded: () => view.folded,
		cue: vi.fn(),
	}
}

// A remote tick over a fake worker, drawing `given`, else the rich round.
async function remote_of(given?: BoardGather): Promise<Remote> {
	const round = given ?? (await run_board_wire_fixture.framed_round())
	const board = harness(LOCAL, [])
	const view = { folded: new Set<SectionKey>(), pane: { size: SIZE }, round: { current: round } }
	const ports = ports_over(board, view)
	const held = { worker: fake_worker() }
	const remote = run_board_tick_thread.remote(() => held.worker)

	remote.spawn(undefined)
	board.clock.now_ms = START

	return {
		board,
		get worker() {
			return held.worker
		},
		ports,
		...view,
		tick: remote.tick,
		respawn: () => {
			held.worker = fake_worker()
			remote.spawn(undefined)
		},
	}
}

// The answer to the worker's last ask, drawn over the state it was asked over and over the rounds the
// worker posted so far (none), landed on the board.
async function answer(remote: Remote, extra: Partial<DrawAnswer> = {}): Promise<void> {
	const ask = remote.worker.asks.at(-1)

	if (ask === undefined) throw new Error('nothing asked')
	const written = { text: AHEAD_TEXT, look: 'own' as const }
	const drawn = { answer: ask.ask, fed: 0, written, view: ask.view, draws: {} }

	remote.worker.emit('message', { ...drawn, ...extra })
	await new Promise((resolve) => setImmediate(resolve))
}

// The first redraw, then the clock moved into the second its base was asked ahead for.
async function first_second(remote: Remote): Promise<BoardState> {
	const state = await remote.tick(run_board_tick.FRESH_STATE, remote.ports)

	remote.board.clock.now_ms = (remote.worker.asks.at(-1)?.at_ms ?? 0) + INTO_SECOND_MS

	return state
}

describe('run_board_tick_thread.remote', () => {
	it('draws the first base here and asks the next second ahead', async () => {
		const remote = await remote_of()

		await remote.tick(run_board_tick.FRESH_STATE, remote.ports)

		expect(remote.board.frames.at(-1)).toContain('kit')
		expect(remote.worker.asks.map((ask) => ask.at_ms)).toStrictEqual([START + SECOND_MS])
	})

	it('writes the base drawn ahead when nothing moved', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		await answer(remote)
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).toBe(AHEAD_TEXT)
	})

	it('draws the new base here after a fold, never the one drawn ahead', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		await answer(remote)
		remote.folded.add('lanes')
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).not.toBe(AHEAD_TEXT)
	})

	it('draws the new base here after a resize', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		await answer(remote)
		remote.pane.size = { ...SIZE, columns: SIZE.columns - 1 }
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).not.toBe(AHEAD_TEXT)
	})
})

// Demo mode's stat row on a base drawn ahead is the one read at the ask, a second before the base
// shows: the board's thread draws no base to read it fresher.
describe('run_board_tick_thread.remote, demo mode', () => {
	it('asks a demo base ahead with the stat row read at the ask', async () => {
		const remote = await remote_of()
		// Demo mode as the draw ports read it (`run-board-tick-draw.ts` → `demo_of`).
		const ports = { ...remote.ports, demo: { value: 'wopr' as const, effect: 'q IDLE' } }

		// A frame drawn in the window open at the ask: read at the ask the window is still open and says
		// none; read at the second the base shows, it is a second old and says its rate.
		run_board_timing_frames.reset_live()
		run_board_timing_frames.spanned(START, FRAME_MS)

		await remote.tick(run_board_tick.FRESH_STATE, ports)
		const [ask] = remote.worker.asks

		expect(ask?.frame_stat).toBe('-- fps · frame -- ms')
		expect(ask?.at_ms).toBe(START + SECOND_MS)
		expect(run_board_timing_frames.live_text(START + SECOND_MS)).toBe(
			'125 fps · 1 drawn · 0 lost · frame 10.0 ms (max 10.0)',
		)
	})
})

// The rich round deciding `cue`.
async function cued_round(cue: CueName): Promise<BoardGather> {
	const round = await run_board_wire_fixture.framed_round()
	const { display } = round

	return { ...round, display: display === undefined ? undefined : { ...display, cue } }
}

describe('run_board_tick_thread.remote, cues', () => {
	it('sounds the cue its round decided, drawing here', async () => {
		const remote = await remote_of(await cued_round('launch'))

		await remote.tick(run_board_tick.FRESH_STATE, remote.ports)

		expect(remote.ports.cue).toHaveBeenCalledExactlyOnceWith('launch')
	})

	// A round the worker posted after its draw read its own: the base drawn ahead is the last round's.
	it('draws here, sounding the cue once on its own round, where a round came after the draw', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		await answer(remote)
		remote.round.current = await cued_round('launch')
		remote.worker.emit('message', { read: remote.round.current })
		await remote.tick(state, remote.ports)

		expect(remote.ports.cue).toHaveBeenCalledExactlyOnceWith('launch')
		expect(remote.board.frames.at(-1)).not.toBe(AHEAD_TEXT)
	})

	it('sounds the cue of a round the worker drew over on the base drawn ahead', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		remote.worker.emit('message', { read: remote.round.current })
		await answer(remote, { fed: 1 })
		remote.round.current = await cued_round('launch')
		await remote.tick(state, remote.ports)

		expect(remote.ports.cue).toHaveBeenCalledExactlyOnceWith('launch')
		expect(remote.board.frames.at(-1)).toBe(AHEAD_TEXT)
	})
})

const DIED: BoardGather = {
	...run_board_gather_listen.EMPTY_READ,
	read_failed_ms: START,
	read_error: 'exit 1',
}

describe('run_board_tick_thread.remote, a worker that died before its first round', () => {
	it('draws the board here every second, the failure said', async () => {
		const remote = await remote_of(DIED)
		const state = await first_second(remote)

		await answer(remote, { written: undefined })
		remote.board.frames.length = 0
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).toContain('exit 1')
	})
})

describe('run_board_tick_thread.remote, the worker', () => {
	it('draws here, never waiting, while the worker has not drawn the base ahead', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		remote.board.frames.length = 0
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).toContain('kit')
	})

	it('draws here once the worker died before drawing the base ahead', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		remote.worker.emit('exit', 1)
		await answer(remote)
		remote.board.frames.length = 0
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).toContain('kit')
	})

	// A worker started again counts its rounds from none, as it counts the rounds it feeds itself.
	it('takes a base drawn ahead by a worker started again over the rounds it posted', async () => {
		const remote = await remote_of()

		remote.worker.emit('message', { read: remote.round.current })
		remote.respawn()
		const state = await first_second(remote)

		await answer(remote)
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).toBe(AHEAD_TEXT)
	})

	it('asks over the view the redraw keeps', async () => {
		const remote = await remote_of()
		const state = await remote.tick(run_board_tick.FRESH_STATE, remote.ports)

		expect(remote.worker.asks.at(-1)?.view).toStrictEqual(view_of(state))
	})
})

describe('run_board_tick_thread.remote, the scroll', () => {
	it('takes the scroll the base drawn ahead clamped as the board’s own', async () => {
		const remote = await remote_of()
		const scroll = run_board_fit_scroll.holder_of()
		const ports = { ...remote.ports, scroll }
		const state = await remote.tick(run_board_tick.FRESH_STATE, ports)
		const clamped = { active: undefined, target: 'queued' as const, offsets: { queued: 2 } }

		remote.board.clock.now_ms = (remote.worker.asks.at(-1)?.at_ms ?? 0) + INTO_SECOND_MS
		await answer(remote, { scroll: clamped })
		await remote.tick(state, ports)

		expect(remote.board.frames.at(-1)).toBe(AHEAD_TEXT)
		expect(scroll.current).toStrictEqual(clamped)
	})
})

describe('run_board_tick_thread.remote, the rounds counted', () => {
	it('counts no failed draw reply or other message as a round the worker posted', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		remote.worker.emit('message', { answer: 0, failed: 'draw threw' })
		remote.worker.emit('message', { heap: 1 })
		await answer(remote)
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).toBe(AHEAD_TEXT)
	})
})
