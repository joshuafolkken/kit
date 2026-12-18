import { launch_timing } from '#scripts/lane/launch-timing'
import { afterEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'

// The board listening to its preparer's thread (`listened`): a thread that could not run — an error,
// or an end before its first message — fails what it held as one that ran and ended does, and the
// preparer stays offered: the next ask starts another thread.

const book = run_board_sound_prepare_book
const LOADED = { loaded_ms: 1, cpu_ms: 1 }

type ThreadEvent = 'message' | 'error' | 'exit'

// A thread stood in for: its listeners, and each event the test sends it.
interface Thread {
	on: (event: ThreadEvent, listener: (value: unknown) => void) => void
	emit: (event: ThreadEvent, value: unknown) => void
}

function thread_of(): Thread {
	const listeners: Array<[ThreadEvent, (value: unknown) => void]> = []

	return {
		on: (event, listener) => {
			listeners.push([event, listener])
		},
		emit: (event, value) => {
			for (const [name, listener] of listeners) if (name === event) listener(value)
		},
	}
}

interface Threads {
	started: Array<Thread>
	posted: Array<unknown>
}

// A preparer whose every start is a thread the test drives.
function offered(): Threads {
	const threads: Threads = { started: [], posted: [] }

	book.offer(() => {
		const thread = thread_of()
		const link: Link = {
			post: (message) => {
				threads.posted.push(message)
			},
			close: () => undefined,
		}

		run_board_sound_prepare_thread.listened(thread, link)
		threads.started.push(thread)

		return link
	})

	return threads
}

function last(threads: Threads): Thread {
	return threads.started.at(-1) ?? thread_of()
}

afterEach(() => {
	book.reset()
})

describe('run_board_sound_prepare_thread.listened — a thread that could not run', () => {
	it.each<[string, (thread: Thread) => void]>([
		['an error', (thread) => thread.emit('error', new Error('ERR_MODULE_NOT_FOUND'))],
		['an end before any message', (thread) => thread.emit('exit', 1)],
		[
			'an end after loading beats alone',
			(thread) => {
				thread.emit('message', { loading: true })
				thread.emit('exit', 1)
			},
		],
	])('fails the ask on %s, and the next ask starts another thread', async (_name, end) => {
		const threads = offered()
		const asked = book.ask('rk800')

		end(last(threads))
		const later = book.ask('wopr')

		end(last(threads))

		expect([await asked, await later]).toStrictEqual(['failed', 'failed'])
		expect([book.can_prepare(), threads.started.length]).toStrictEqual([true, 2])
	})
})

// The `--timing` rows of the threads a board starts: each thread's load and close its own row, though
// two have the same figures (`launch_timing.mark` keeps the first row of a name).
describe('run_board_sound_prepare_thread — the timing rows of many threads', () => {
	afterEach(() => {
		launch_timing.clear()
	})

	it('prints a row for each thread’s load and each close', () => {
		const threads = offered()

		for (const theme of ['rk800', 'wopr']) {
			void book.ask(theme)
			last(threads).emit('message', LOADED)
			last(threads).emit('exit', 0)
		}

		for (let close = 0; close < 2; close += 1) {
			run_board_sound_prepare_thread.link_of({ postMessage: () => undefined }).close()
		}

		const rows = launch_timing.phases().map(({ name }) => name.replace(/ \(cpu.*$/u, ''))

		expect(rows.filter((name) => name.startsWith('sound preparer'))).toHaveLength(4)
	})
})

describe('run_board_sound_prepare_thread.listened — a thread that ran', () => {
	it('fails only the production that failed, and works the next ask again', async () => {
		const threads = offered()
		const asked = book.ask('skynet')

		last(threads).emit('message', LOADED)
		last(threads).emit('message', { theme: 'skynet', event: 'start' })
		last(threads).emit('message', { theme: 'skynet', event: 'fail' })
		void book.ask('skynet')

		expect(await asked).toBe('failed')
		expect([book.can_prepare(), threads.posted.length]).toStrictEqual([true, 2])
	})

	it('starts another on the next ask once it has ended', () => {
		const threads = offered()

		void book.ask('skynet')
		last(threads).emit('message', LOADED)
		last(threads).emit('exit', 0)
		void book.ask('skynet')

		expect([book.can_prepare(), threads.started.length]).toStrictEqual([true, 2])
	})

	it('fails what it held on an error, and starts another on the next ask', async () => {
		const threads = offered()
		const asked = book.ask('rk800')

		last(threads).emit('message', LOADED)
		last(threads).emit('error', new Error('a source file went missing'))

		expect(await asked).toBe('failed')
		void book.ask('rk800')
		expect([book.can_prepare(), threads.started.length]).toStrictEqual([true, 2])
	})
})
