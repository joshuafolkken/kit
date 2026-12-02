import { launch_timing } from '#scripts/lane/launch-timing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_gather_listen, type GatherWorker, type Thread } from './run-board-gather-listen'
import type { BoardGather } from './run-board-state'

// joshuafolkken/kit#9216: the side that listens to a gather worker, shared by the board's own thread
// and the worker's draw — a round posted kept as the latest, a cue taken once, a dead worker said.

const { EMPTY_READ, keep, latest_of, listen, take_cue } = run_board_gather_listen
const FAILED_MS = 5
// A reason a draw or a round threw with.
const DRAW_FAILED = 'draw threw'

interface Fake extends GatherWorker {
	emit: (event: string, value?: unknown) => void
}

function fake_worker(): Fake {
	const listeners = new Map<string, (value: unknown) => void>()

	return {
		on: (event, listener) => listeners.set(event, listener),
		unref: vi.fn(),
		emit: (event, value) => listeners.get(event)?.(value),
	}
}

function thread_of(worker?: GatherWorker): Thread {
	return { worker, latest: undefined, waiting: [] }
}

const CUED: BoardGather = { ...EMPTY_READ, display: undefined }

describe('run_board_gather_listen', () => {
	it('hands a waiting redraw the first round posted', async () => {
		const worker = fake_worker()
		const thread = thread_of(worker)

		listen(thread, worker, () => 0)
		const waiting = latest_of(thread)

		worker.emit('message', { read: { ...EMPTY_READ, local: undefined } })

		const round = await waiting

		expect(round.read_failed_ms).toBeUndefined()
	})

	it('says a worker that exited failed, from when it did', () => {
		const worker = fake_worker()
		const thread = thread_of(worker)

		listen(thread, worker, () => FAILED_MS)
		worker.emit('exit', 1)

		expect(thread).toMatchObject({
			worker: undefined,
			latest: { read_failed_ms: FAILED_MS, read_error: 'exit 1' },
		})
	})
})

// The worker's draw replies share the port its rounds come on: a draw that threw is no failed round.
describe('run_board_gather_listen, a reply to a draw on the rounds port', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('takes a failed draw reply for no round: the latest kept, no read error, no launch mark', () => {
		const worker = fake_worker()
		const thread = thread_of(worker)

		listen(thread, worker, () => FAILED_MS)
		worker.emit('message', { read: { ...EMPTY_READ, local: undefined } })
		const { latest } = thread
		const mark = vi.spyOn(launch_timing, 'mark')

		worker.emit('message', { answer: 1, failed: DRAW_FAILED })

		expect(thread.latest).toBe(latest)
		expect(thread.latest?.read_error).toBeUndefined()
		expect(mark).not.toHaveBeenCalled()
	})

	it('says a failed round failed, and marks its answer', () => {
		const worker = fake_worker()
		const thread = thread_of(worker)
		const mark = vi.spyOn(launch_timing, 'mark')

		listen(thread, worker, () => FAILED_MS)
		worker.emit('message', { failed: DRAW_FAILED })

		expect(thread.latest).toMatchObject({ read_failed_ms: FAILED_MS, read_error: DRAW_FAILED })
		expect(mark).toHaveBeenCalledOnce()
	})
})

describe('run_board_gather_listen, the round held', () => {
	it('keeps a saved round only where none is held', () => {
		const thread = thread_of()
		const held = { ...CUED, read_ms: 1 }

		keep(thread, held)
		keep(thread, CUED)

		expect(thread.latest).toBe(held)
	})

	it('takes a cue once', () => {
		const thread = thread_of()
		const display = { cue: 'launch' } as unknown as BoardGather['display']

		thread.latest = { ...CUED, display }
		take_cue(thread)

		expect(thread.latest.display?.cue).toBeUndefined()
	})
})
