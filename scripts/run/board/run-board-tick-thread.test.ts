import { describe, expect, it, vi } from 'vitest'
import { run_board_draw_ask, type DrawAnswer, type DrawAsk } from './run-board-draw-ask'
import type { SectionKey } from './run-board-fit'
import { run_board_fixture } from './run-board-fixture'
import { run_board_gather_listen, type GatherWorker } from './run-board-gather-listen'
import type { CueName } from './run-board-sound-cues'
import type { BoardGather, BoardPorts, BoardState, Tick } from './run-board-state'
import { run_board_tick } from './run-board-tick'
import { run_board_tick_thread } from './run-board-tick-thread'
import { run_board_wire_fixture } from './run-board-wire-fixture'

// joshuafolkken/kit#9216: a live terminal board's redraw takes the base its worker drew ahead where
// nothing the draw reads moved and the redraw falls in that second; after a fold or a resize it draws
// the new base on its own thread at once, so the base drawn for the old screen never shows, and the
// dropped base's cue still sounds. A worker that dies fails the redraw waiting on it.

const { LOCAL, START, harness } = run_board_fixture
const { view_of } = run_board_draw_ask
const SECOND_MS = 1000
const INTO_SECOND_MS = 5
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
}

// The board's ports over `round`, its folds and its pane read off `view`.
function ports_over(
	board: Remote['board'],
	round: BoardGather,
	view: Pick<Remote, 'folded' | 'pane'>,
): BoardPorts {
	return {
		...board.ports,
		gather: async () => round,
		size: () => view.pane.size,
		folded: () => view.folded,
		cue: vi.fn(),
	}
}

// A remote tick over a fake worker, drawing `given`, else the rich round.
async function remote_of(given?: BoardGather): Promise<Remote> {
	const round = given ?? (await run_board_wire_fixture.framed_round())
	const board = harness(LOCAL, [])
	const worker = fake_worker()
	const remote = run_board_tick_thread.remote(() => worker)
	const view = { folded: new Set<SectionKey>(), pane: { size: SIZE } }
	const ports = ports_over(board, round, view)

	remote.spawn(undefined)
	board.clock.now_ms = START

	return { board, worker, ports, ...view, tick: remote.tick }
}

// The answer to the worker's last ask, drawn over the state it was asked over.
function answer(remote: Remote, extra: Partial<DrawAnswer> = {}): void {
	const ask = remote.worker.asks.at(-1)

	if (ask === undefined) throw new Error('nothing asked')
	const written = { text: AHEAD_TEXT, look: 'own' as const }

	remote.worker.emit('message', { answer: ask.ask, written, view: ask.view, draws: {}, ...extra })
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

		answer(remote)
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).toBe(AHEAD_TEXT)
	})

	it('draws the new base here after a fold, never the one drawn ahead, its cue still sounded', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		answer(remote, { cue: 'launch' })
		remote.folded.add('lanes')
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).not.toBe(AHEAD_TEXT)
		expect(remote.ports.cue).toHaveBeenCalledWith('launch')
	})

	it('draws the new base here after a resize', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)

		answer(remote)
		remote.pane.size = { ...SIZE, columns: SIZE.columns - 1 }
		await remote.tick(state, remote.ports)

		expect(remote.board.frames.at(-1)).not.toBe(AHEAD_TEXT)
	})
})

// The rich round deciding `cue`.
async function cued_round(cue: CueName): Promise<BoardGather> {
	const round = await run_board_wire_fixture.framed_round()
	const { display } = round

	return { ...round, display: display === undefined ? undefined : { ...display, cue } }
}

describe('run_board_tick_thread.remote, cues', () => {
	it('sounds no cue drawing here; the base drawn ahead sounds it, once', async () => {
		const remote = await remote_of(await cued_round('launch'))
		const state = await first_second(remote)

		expect(remote.ports.cue).not.toHaveBeenCalled()
		answer(remote, { cue: 'launch' })
		await remote.tick(state, remote.ports)

		expect(remote.ports.cue).toHaveBeenCalledOnce()
	})
})

describe('run_board_tick_thread.remote, a worker that died before its first round', () => {
	it('still draws the board here, the failure said', async () => {
		const died = {
			...run_board_gather_listen.EMPTY_READ,
			read_failed_ms: START,
			read_error: 'exit 1',
		}
		const remote = await remote_of(died)

		await remote.tick(run_board_tick.FRESH_STATE, remote.ports)

		expect(remote.board.frames.at(-1)).toContain('exit 1')
	})
})

describe('run_board_tick_thread.remote, the worker', () => {
	it('fails the redraw waiting on a worker that died', async () => {
		const remote = await remote_of()
		const state = await first_second(remote)
		const waiting = remote.tick(state, remote.ports)

		remote.worker.emit('exit', 1)

		await expect(waiting).rejects.toThrow('exit 1')
	})

	it('asks over the view the redraw keeps', async () => {
		const remote = await remote_of()
		const state = await remote.tick(run_board_tick.FRESH_STATE, remote.ports)

		expect(remote.worker.asks.at(-1)?.view).toStrictEqual(view_of(state))
	})
})
