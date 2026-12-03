import { afterEach, describe, expect, it } from 'vitest'
import {
	run_board_sound_prepare_book,
	type Link,
	type Status,
} from './run-board-sound-prepare-book'

// The board's bookkeeping of its sound preparer: each theme's status moves only by `step`, a theme is
// produced once at a time whoever asks, a failed one is retried by the next ask, and the book is empty
// once everything asked is answered and the preparer closed.

const book = run_board_sound_prepare_book

// A preparer that records what reaches it.
interface FakeLink extends Link {
	posted: Array<unknown>
	closes: number
	starts: number
}

function offered(): FakeLink {
	const link: FakeLink = {
		posted: [],
		closes: 0,
		starts: 0,
		post: (message) => {
			link.posted.push(message)
		},
		close: () => {
			link.closes += 1
		},
	}

	book.offer(() => {
		link.starts += 1

		return link
	})

	return link
}

afterEach(() => {
	book.reset()
})

describe('run_board_sound_prepare_book.step — the status machine', () => {
	const cases: ReadonlyArray<[Status, Parameters<typeof book.step>[1], Status]> = [
		['missing', 'ask', 'queued'],
		['queued', 'ask', 'queued'],
		['queued', 'start', 'in_flight'],
		['queued', 'gone', 'failed'],
		['in_flight', 'ask', 'in_flight'],
		['in_flight', 'done', 'ready'],
		['in_flight', 'fail', 'failed'],
		['in_flight', 'gone', 'failed'],
		['ready', 'ask', 'queued'],
		['failed', 'ask', 'queued'],
		['missing', 'done', 'missing'],
		['ready', 'start', 'ready'],
	]

	it.each(cases)('%s on %s → %s', (from, event, to) => {
		expect(book.step(from, event)).toBe(to)
	})
})

describe('run_board_sound_prepare_book.ask — one production per theme', () => {
	it('starts the preparer once and posts the first ask of a theme', () => {
		const link = offered()

		void book.ask('rk800')

		expect(link.starts).toBe(1)
		expect(link.posted).toStrictEqual([{ theme: 'rk800', parts: [] }])
		expect(book.status_of('rk800')).toBe('queued')
	})

	it('posts a queued theme again (to the front) but nothing for one in flight', () => {
		const link = offered()

		void book.ask('rk800')
		void book.ask('rk800')
		book.heard({ theme: 'rk800', event: 'start' })
		void book.ask('rk800')
		void book.ask('rk800')

		expect(link.posted).toHaveLength(2)
		expect(book.status_of('rk800')).toBe('in_flight')
	})

	it('answers every requester of a theme from its one production, and keeps no entry', async () => {
		offered()
		const answers = [book.ask('wopr'), book.ask('wopr'), book.ask('wopr')]

		book.heard({ theme: 'wopr', event: 'start' })
		book.heard({ theme: 'wopr', event: 'done', renders: 5 })

		await expect(Promise.all(answers)).resolves.toStrictEqual(['ready', 'ready', 'ready'])
		expect(book.status_of('wopr')).toBe('missing')
	})
})

describe('run_board_sound_prepare_book.ask — parts, and no preparer', () => {
	it('posts parts asked of a theme in flight, so they follow its production', () => {
		const link = offered()

		void book.ask('rk800')
		book.heard({ theme: 'rk800', event: 'start' })
		void book.ask('rk800', [['opening', 3000]])

		expect(link.posted.at(-1)).toStrictEqual({ theme: 'rk800', parts: [['opening', 3000]] })
	})

	it('fails at once where no preparer can be started', async () => {
		await expect(book.ask('rk800')).resolves.toBe('failed')
		expect(book.is_empty()).toBe(true)
	})
})

describe('run_board_sound_prepare_book — a failed production is retried', () => {
	it('answers failed, leaves no entry, and posts the next ask again', async () => {
		const link = offered()
		const first = book.ask('isac')

		book.heard({ theme: 'isac', event: 'start' })
		book.heard({ theme: 'isac', event: 'fail' })

		await expect(first).resolves.toBe('failed')
		expect(book.status_of('isac')).toBe('missing')
		void book.ask('isac')
		expect(link.posted).toHaveLength(2)
	})

	it('fails everything the preparer held when it is gone, and starts a new one on the next ask', async () => {
		const link = offered()
		const held = [book.ask('magi'), book.ask('ghost')]

		book.heard({ theme: 'magi', event: 'start' })
		book.gone()

		await expect(Promise.all(held)).resolves.toStrictEqual(['failed', 'failed'])
		expect(book.is_empty()).toBe(true)
		void book.ask('magi')
		expect(link.starts).toBe(2)
	})
})

describe('run_board_sound_prepare_book — the preparer closed once idle', () => {
	it('closes an idle preparer with nothing outstanding, leaving the book empty', () => {
		const link = offered()

		book.sweep()
		book.want(() => true)
		book.sweep()
		book.heard({ theme: 'flux', event: 'done', renders: 0 })
		book.heard({ idle: true })

		expect(link.starts).toBe(1)
		expect(link.closes).toBe(1)
		expect(book.is_empty()).toBe(true)
	})

	it('leaves an idle preparer open while an ask is on its way', () => {
		const link = offered()

		book.want(() => true)
		book.sweep()
		void book.ask('codec')
		book.heard({ idle: true })

		expect(link.closes).toBe(0)
		expect(book.is_empty()).toBe(false)
	})

	it('sweeps nothing while the board does not want sounds', () => {
		const link = offered()

		book.sweep()

		expect(link.starts).toBe(0)
	})
})
