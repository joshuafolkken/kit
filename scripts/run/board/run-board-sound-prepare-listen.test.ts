import { afterEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_prepare_listen, type Listened } from './run-board-sound-prepare-listen'

// How the board hears a preparer's thread, a Node thread's or a browser worker's alike: each message
// seen by the link's own `noted` before the book takes it, and an error, before the first message too,
// failing what it held. `run-board-sound-prepare-thread.listened.test.ts`
// covers the rest through the Node link.

const book = run_board_sound_prepare_book

type Emit = (event: 'message' | 'error' | 'exit', value: unknown) => void

function thread_of(): { thread: Listened; emit: Emit } {
	const listeners: Array<[string, (value: unknown) => void]> = []

	return {
		thread: {
			on: (event, listener) => {
				listeners.push([event, listener])
			},
		},
		emit: (event, value) => {
			for (const [name, listener] of listeners) if (name === event) listener(value)
		},
	}
}

function nothing(): void {
	// the test's link takes nothing
}

// The book offered a preparer whose start is `link`, heard through `listened` with `noted`.
function offered(noted?: (value: unknown) => void): Emit {
	const { thread, emit } = thread_of()
	const link: Link = { post: nothing, close: nothing }

	book.offer(() => {
		run_board_sound_prepare_listen.listened(thread, link, noted)

		return link
	})

	return emit
}

afterEach(() => {
	book.reset()
})

describe('run_board_sound_prepare_listen.listened', () => {
	it('shows each message to `noted` before the book answers the ask', async () => {
		const seen: Array<string> = []
		const emit = offered((value) => {
			seen.push(`${JSON.stringify(value)} ${book.status_of('wopr')}`)
		})
		const asked = book.ask('wopr')

		emit('message', { id: 'wopr', event: 'start' })
		emit('message', { id: 'wopr', event: 'done' })

		expect(await asked).toBe('ready')
		expect(seen).toStrictEqual([
			'{"id":"wopr","event":"start"} queued',
			'{"id":"wopr","event":"done"} in_flight',
		])
	})

	it('fails what a preparer held that errs having sent nothing but load beats, keeping it offered', async () => {
		const emit = offered()
		const asked = book.ask('wopr')

		emit('message', { loading: true })
		emit('error', new Error('no script'))

		expect(await asked).toBe('failed')
		expect([book.can_prepare(), book.is_empty()]).toStrictEqual([true, true])
	})

	it('keeps a preparer that ran and then ended, failing only what it held', async () => {
		const emit = offered()
		const asked = book.ask('wopr')

		emit('message', { loaded_ms: 1 })
		emit('exit', 0)

		expect(await asked).toBe('failed')
		expect(book.can_prepare()).toBe(true)
	})
})
