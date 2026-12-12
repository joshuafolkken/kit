import { run_board_sound_codec_variant } from '#scripts/run/board/sound/run-board-sound-codec-variant'
import {
	run_board_sound_prepare_ask,
	type PartAsk,
} from '#scripts/run/board/sound/run-board-sound-prepare-ask'
import { run_board_sound_prepare_book } from '#scripts/run/board/sound/run-board-sound-prepare-book'
import { run_board_sound_showing } from '#scripts/run/board/sound/run-board-sound-showing'
import { run_board_sound_wav } from '#scripts/run/board/sound/run-board-sound-wav'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
	run_board_web_sound_prepare,
	type Construct,
	type WebWorker,
} from './run-board-web-sound-prepare'
import { run_board_sound_store } from './run-board-web-sound-store'

// The page's sound preparer (`run-board-web-sound-prepare.ts`) over a fake `Worker` on a real
// `MessageChannel`, the test playing the worker: a page offers one only where a worker bundle is
// served and a worker can be made; a sound the worker sends lands in the page's store once before the
// ask resolves, nothing rendered on the page; bytes of another digest are refused and the worker
// ended; a worker that cannot be made, errs before its first message or never loads fails the ask, and
// the next ask starts another.

vi.mock('../sound/run-board-sound-store', async () => await import('./run-board-web-sound-store'))

const book = run_board_sound_prepare_book

// An ask carries the codec SOUND slot, read from `JOSH_BOARD_CODEC_SOUND` at import: pinned to SOUND 1
// so a shell that picked another slot does not move these asks.
beforeEach(() => {
	run_board_sound_codec_variant.set_variant('1')
})
const URL_PATH = '/run-board-web-sound-worker.0123456789ab.js'
const PAGE = { worker_url: URL_PATH }
const HANDLE = 'web-sound:fixture-sent.wav'
const BYTES = [1, 2, 3, 4]
const OPENING: PartAsk = ['opening', 500]
// A browser that makes no worker.
const NO_WORKER: Construct | undefined = undefined

// A worker the test plays: what the page posted to it, its own end of the channel, and its errors.
interface Played {
	worker: WebWorker
	inside: MessagePort
	received: Array<Record<string, unknown>>
	fail: () => void
	terminated: { is_done: boolean }
}

function played(): Played {
	const { port1, port2 } = new MessageChannel()
	const errors = new EventTarget()
	const received: Array<Record<string, unknown>> = []
	const terminated = { is_done: false }

	port2.addEventListener('message', (event) => {
		received.push(event.data as Record<string, unknown>)
	})
	port1.start()
	port2.start()

	return {
		worker: {
			postMessage: (message) => {
				port1.postMessage(message)
			},
			terminate: () => {
				terminated.is_done = true
				port1.close()
			},
			addEventListener: (type, listener) => {
				if (type === 'message') port1.addEventListener('message', listener)
				else errors.addEventListener(type, listener)
			},
		},
		inside: port2,
		received,
		fail: () => errors.dispatchEvent(new Event('error', { cancelable: true })),
		terminated,
	}
}

// A browser that makes a fresh played worker at each start, each kept in `workers`.
function made(): { workers: Array<Played>; construct: Construct } {
	const workers: Array<Played> = []

	return {
		workers,
		construct: () => {
			const worker = played()

			workers.push(worker)

			return worker.worker
		},
	}
}

// Settles once `is_met` holds, a timer's turn at a time, so the channel's messages arrive.
async function until(is_met: () => boolean): Promise<void> {
	if (is_met()) return
	await new Promise((resolve) => {
		setTimeout(resolve, 0)
	})
	await until(is_met)
}

// The test's worker answering the ask `id` as the real one does: its start, the sound it wrote with
// its digest, and the ask done.
function answered(inside: MessagePort, id: string, digest: string): void {
	inside.postMessage({ loaded_ms: 1 })
	inside.postMessage({ id, theme: id, event: 'start' })
	inside.postMessage({ wrote: HANDLE, bytes: new Uint8Array(BYTES), digest })
	inside.postMessage({ id, theme: id, renders: 1, cpu_ms: 0, wall_ms: 0, event: 'done' })
}

// The test's worker loaded and started on the ask `id`.
function started_on(inside: MessagePort, id: string): void {
	inside.postMessage({ loaded_ms: 1 })
	inside.postMessage({ id, theme: id, event: 'start' })
}

afterEach(() => {
	book.reset()
	vi.restoreAllMocks()
})

describe('run_board_web_sound_prepare.offer', () => {
	it('offers a preparer where a worker bundle is served and a worker can be made', () => {
		run_board_web_sound_prepare.offer(PAGE, () => played().worker)

		expect(book.can_prepare()).toBe(true)
	})

	it('offers none where no worker bundle is served, or the browser makes no worker', () => {
		run_board_web_sound_prepare.offer({}, () => played().worker)
		const unserved = book.can_prepare()

		run_board_web_sound_prepare.offer(PAGE, NO_WORKER)

		expect([unserved, book.can_prepare()]).toStrictEqual([false, false])
	})

	it('starts the worker as the page loads; an ask after it starts no other', () => {
		const construct = vi.fn(() => played().worker)

		run_board_web_sound_prepare.offer(PAGE, construct)
		const on_load = construct.mock.calls.length

		void book.ask('wopr')

		expect([on_load, construct.mock.calls.length]).toStrictEqual([1, 1])
	})

	it("gives the `?stats` box the worker's line", () => {
		const sound = vi.fn()

		run_board_web_sound_prepare.offer({ ...PAGE, stats: { sound } }, () => played().worker)

		expect(sound).toHaveBeenCalledWith(run_board_web_sound_prepare.stats_line)
	})

	it('says the worker’s standing, asks, sent and refused — and no page renders, as it makes none', () => {
		expect(run_board_web_sound_prepare.stats_line()).toMatch(
			/^sound worker {6}\S.* {2}asks \d+ {2}sent \d+ {2}refused \d+$/u,
		)
	})
})

describe('run_board_web_sound_prepare — an answer', () => {
	it("writes the worker's sound into the page's store once, then resolves the ask", async () => {
		const worker = played()
		const write = vi.spyOn(run_board_sound_store, 'write')

		run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
		const asked = book.ask('wopr')

		await until(() => worker.received.length === 2)
		answered(worker.inside, 'wopr', run_board_sound_wav.digest())

		expect(await asked).toBe('ready')
		expect(write).toHaveBeenCalledTimes(1)
		expect([...(run_board_sound_store.bytes_of(HANDLE) ?? [])]).toStrictEqual(BYTES)
	})

	it('renders nothing on the page while the worker answers', async () => {
		const worker = played()
		const renders = run_board_sound_wav.render_count()

		run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
		const asked = book.ask('wopr')

		await until(() => worker.received.length === 2)
		answered(worker.inside, 'wopr', run_board_sound_wav.digest())
		await asked

		expect(run_board_sound_wav.render_count()).toBe(renders)
	})
})

// The page's start takes the terminal's path (`run-board-sound-showing.ts` → `launched`): a sound-on
// start asks the page's worker for its theme and opening and waits for the answer.
describe('run_board_web_sound_prepare — the page’s start', () => {
	it('asks the worker for the shown theme and its opening, and waits for the answer', async () => {
		const worker = played()
		const board = run_board_sound_showing.readied(
			() => 'wopr',
			{ theme: 'wopr', warmed: undefined },
			{ keys: { folded: undefined, sound: () => true } },
		)

		run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
		const is_asked = board.start(() => ({ waited: [OPENING], ahead: [] }))

		await until(() => worker.received.length === 3)
		run_board_sound_wav.withhold(() => false)

		expect([is_asked, board.is_waiting()]).toStrictEqual([true, true])
		expect(worker.received.slice(1)).toStrictEqual([
			{ id: 'wopr', theme: 'wopr', variant: '1' },
			run_board_sound_prepare_ask.part_ask('wopr', OPENING),
		])
	})
})

describe('run_board_web_sound_prepare — the digest', () => {
	it("posts the page's digest before the ask, so the worker refuses to run under another", async () => {
		const worker = played()

		run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
		void book.ask('wopr')
		await until(() => worker.received.length === 2)

		expect(worker.received).toStrictEqual([
			{ digest: run_board_sound_wav.digest() },
			{ id: 'wopr', theme: 'wopr', variant: '1' },
		])
	})

	it('refuses bytes of another digest and ends the worker: the ask fails, the next starts another', async () => {
		const { workers, construct } = made()
		const write = vi.spyOn(run_board_sound_store, 'write')

		run_board_web_sound_prepare.offer(PAGE, construct)
		const asked = book.ask('wopr')

		await until(() => workers[0]?.received.length === 2)
		answered(workers[0]?.inside ?? played().inside, 'wopr', 'another digest')

		expect([await asked, write.mock.calls.length]).toStrictEqual(['failed', 0])
		expect(run_board_web_sound_prepare.stats_line()).toContain('refused 1')
		void book.ask('wopr')
		expect([workers[0]?.terminated.is_done, workers.length]).toStrictEqual([true, 2])
	})
})

describe('run_board_web_sound_prepare — a worker that cannot serve', () => {
	it('fails the ask where the browser cannot make the worker, and tries again at the next ask', async () => {
		const construct = vi.fn((): WebWorker => {
			throw new Error('blocked')
		})

		run_board_web_sound_prepare.offer(PAGE, construct)

		expect([await book.ask('wopr'), await book.ask('wopr')]).toStrictEqual(['failed', 'failed'])
		expect([book.can_prepare(), construct.mock.calls.length]).toStrictEqual([true, 3])
	})

	it('fails what a worker held whose script errs before its first message, the next ask starting another', async () => {
		const { workers, construct } = made()

		run_board_web_sound_prepare.offer(PAGE, construct)
		const asked = book.ask('wopr')

		workers[0]?.fail()

		expect(await asked).toBe('failed')
		void book.ask('wopr')
		expect([book.can_prepare(), workers.length]).toStrictEqual([true, 2])
	})

	it('keeps offering after an error once the worker ran: only what it held fails', async () => {
		const worker = played()

		run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
		const asked = book.ask('wopr')

		worker.inside.postMessage({ loaded_ms: 1 })
		worker.inside.postMessage({ id: 'wopr', theme: 'wopr', event: 'start' })
		await until(() => book.status_of('wopr') === 'in_flight')
		worker.fail()

		expect(await asked).toBe('failed')
		expect(book.can_prepare()).toBe(true)
	})
})

describe('run_board_web_sound_prepare — a worker that errs', () => {
	it('is ended, so no orphan stays alive for the page’s life', async () => {
		const worker = played()

		run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
		const asked = book.ask('wopr')

		worker.fail()

		expect([await asked, worker.terminated.is_done]).toStrictEqual(['failed', true])
	})
})

// A worker script slower to arrive than the book's silence (`SILENCE_MS`) — a start's ask is held
// while it downloads: it is let go as one that ran and then hung is, as on a terminal — what it held
// fails, the showing starts silent, and the next ask starts another.
describe('run_board_web_sound_prepare — a worker taken as hung', () => {
	it.each([
		['still loading', false],
		['that ran', true],
	])(
		'a worker %s (%s): let go, what it held failed, the preparer still offered',
		async (_name, is_loaded) => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
			const worker = played()

			run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
			const asked = book.ask('wopr')

			if (is_loaded) started_on(worker.inside, 'wopr')
			await vi.waitFor(() => {
				expect(book.status_of('wopr')).toBe(is_loaded ? 'in_flight' : 'queued')
			})
			vi.advanceTimersByTime(book.SILENCE_MS)

			expect(await asked).toBe('failed')
			expect([book.can_prepare(), worker.terminated.is_done]).toStrictEqual([true, true])
			vi.useRealTimers()
		},
	)
})
