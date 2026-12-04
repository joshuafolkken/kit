import { afterEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'

// The board listening to its preparer's thread (`listened`): a thread that could not run — an error,
// or an end before its first message — is dropped for good and never started again; one that ran and
// ended, or whose production failed, leaves the preparer offered, and the next ask is worked again.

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
	])('drops the preparer on %s and starts no other over later asks', async (_name, end) => {
		const threads = offered()
		const asked = book.ask('rk800')

		end(last(threads))
		const later = await Promise.all(
			['wopr', 'trace', 'flux'].map(async (theme) => await book.ask(theme)),
		)

		expect([await asked, ...later]).toStrictEqual(['failed', 'failed', 'failed', 'failed'])
		expect([book.can_prepare(), threads.started.length]).toStrictEqual([false, 1])
	})
})

describe('run_board_sound_prepare_thread.listened — a thread that ran', () => {
	it('fails only the production that failed, and works the next ask again', async () => {
		const threads = offered()
		const asked = book.ask('isac')

		last(threads).emit('message', LOADED)
		last(threads).emit('message', { theme: 'isac', event: 'start' })
		last(threads).emit('message', { theme: 'isac', event: 'fail' })
		void book.ask('isac')

		expect(await asked).toBe('failed')
		expect([book.can_prepare(), threads.posted.length]).toStrictEqual([true, 2])
	})

	it('starts another on the next ask once it has ended', () => {
		const threads = offered()

		void book.ask('magi')
		last(threads).emit('message', LOADED)
		last(threads).emit('exit', 0)
		void book.ask('magi')

		expect([book.can_prepare(), threads.started.length]).toStrictEqual([true, 2])
	})

	it('fails what it held on an error, and starts another on the next ask', async () => {
		const threads = offered()
		const asked = book.ask('ghost')

		last(threads).emit('message', LOADED)
		last(threads).emit('error', new Error('a source file went missing'))

		expect(await asked).toBe('failed')
		void book.ask('ghost')
		expect([book.can_prepare(), threads.started.length]).toStrictEqual([true, 2])
	})
})
