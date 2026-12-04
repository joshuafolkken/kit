import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_prepare_book } from './run-board-sound-prepare-book'
import { run_board_sound_wav } from './run-board-sound-wav'
import { run_board_web_sound_prepare, type WebWorker } from './run-board-web-sound-prepare'
import { run_board_sound_store } from './run-board-web-sound-store'

// The page's sound preparer (`run-board-web-sound-prepare.ts`) over a fake `Worker` on a real
// `MessageChannel`, the test playing the worker: a page offers one only where a worker bundle is
// served and a worker can be made; a sound the worker sends lands in the page's store once before the
// ask resolves, nothing rendered on the page; bytes of another digest are refused and the worker
// dropped; a worker that cannot be made, or errs before its first message, is dropped and the page
// renders as it did.

vi.mock('./run-board-sound-store', async () => await import('./run-board-web-sound-store'))

const book = run_board_sound_prepare_book
const URL_PATH = '/run-board-web-sound-worker.0123456789ab.js'
const PAGE = { worker_url: URL_PATH }
const HANDLE = 'web-sound:fixture-sent.wav'
const BYTES = [1, 2, 3, 4]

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

		run_board_web_sound_prepare.offer(PAGE, undefined)

		expect([unserved, book.can_prepare()]).toStrictEqual([false, false])
	})

	it('starts no worker until the board asks', () => {
		const construct = vi.fn(() => played().worker)

		run_board_web_sound_prepare.offer(PAGE, construct)

		expect(construct).not.toHaveBeenCalled()
	})

	it("gives the `?stats` box the worker's line", () => {
		const sound = vi.fn()

		run_board_web_sound_prepare.offer({ ...PAGE, stats: { sound } }, () => played().worker)

		expect(sound).toHaveBeenCalledWith(run_board_web_sound_prepare.stats_line)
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

describe('run_board_web_sound_prepare — the digest', () => {
	it("posts the page's digest before the ask, so the worker refuses to run under another", async () => {
		const worker = played()

		run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
		void book.ask('wopr')
		await until(() => worker.received.length === 2)

		expect(worker.received).toStrictEqual([
			{ digest: run_board_sound_wav.digest() },
			{ id: 'wopr', theme: 'wopr' },
		])
	})

	it('refuses bytes of another digest, drops the worker and ends it, the page rendering from here', async () => {
		const worker = played()
		const write = vi.spyOn(run_board_sound_store, 'write')

		run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
		const asked = book.ask('wopr')

		await until(() => worker.received.length === 2)
		answered(worker.inside, 'wopr', 'another digest')

		expect(await asked).toBe('failed')
		expect(write).not.toHaveBeenCalled()
		expect([book.can_prepare(), worker.terminated.is_done]).toStrictEqual([false, true])
		expect(run_board_web_sound_prepare.stats_line()).toContain('refused (page renders)')
	})
})

describe('run_board_web_sound_prepare — a worker that cannot serve', () => {
	it('drops a worker the browser cannot make: the ask fails and the page renders', async () => {
		run_board_web_sound_prepare.offer(PAGE, () => {
			throw new Error('blocked')
		})

		expect(await book.ask('wopr')).toBe('failed')
		expect(book.can_prepare()).toBe(false)
	})

	it('drops a worker whose script errs before its first message', async () => {
		const worker = played()

		run_board_web_sound_prepare.offer(PAGE, () => worker.worker)
		const asked = book.ask('wopr')

		worker.fail()

		expect(await asked).toBe('failed')
		expect(book.can_prepare()).toBe(false)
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
