import { afterEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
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

function link_of(): FakeLink {
	const link: FakeLink = {
		posted: [],
		closes: 0,
		starts: 1,
		post: (message) => {
			link.posted.push(message)
		},
		close: () => {
			link.closes += 1
		},
	}

	return link
}

// A preparer that is a new link at each start, every one kept in the list returned.
function offered_each(): Array<FakeLink> {
	const links: Array<FakeLink> = []

	book.offer(() => {
		const link = link_of()

		links.push(link)

		return link
	})

	return links
}

// The `index`th preparer started.
function nth(links: ReadonlyArray<FakeLink>, index: number): FakeLink {
	const link = links[index]

	if (link === undefined) throw new Error(`no preparer ${String(index)} started`)

	return link
}

// The ask `id`'s production started and done by `link`, which then idles.
function answered(link: FakeLink, id: string): void {
	book.heard(link, { id, event: 'start' })
	book.heard(link, { id, event: 'done', renders: 1 })
	book.heard(link, { idle: true })
}

afterEach(() => {
	book.reset()
})

// A preparer started by an ask, which it answered, then idle holding `bytes`; every preparer started
// kept in the list returned.
function swept(bytes: number): Array<FakeLink> {
	const links = offered_each()

	book.want(() => true)
	void book.ask('isac')
	book.heard(nth(links, 0), { id: 'isac', event: 'start' })
	book.heard(nth(links, 0), { id: 'isac', event: 'done' })
	book.heard(nth(links, 0), { idle: true, held_bytes: bytes })

	return links
}

const OVER = book.RECYCLE_BYTES + 1

// The sweep's preparer idles holding more than the cap: it is closed and a fresh one started at once;
// the closed one's late idle and its end leave the fresh one be, which answers the asks after.
describe('run_board_sound_prepare_book — a preparer recycled at its idle', () => {
	it('closes it once and starts one fresh, which answers the next ask and is kept', async () => {
		const links = swept(OVER)
		const answer = book.ask('rk800')

		book.heard(nth(links, 0), { idle: true, held_bytes: OVER })
		book.gone(nth(links, 0))
		expect([links.length, nth(links, 0).closes, nth(links, 1).closes]).toStrictEqual([2, 1, 0])
		expect(nth(links, 1).posted).toStrictEqual([{ id: 'rk800', theme: 'rk800' }])
		answered(nth(links, 1), 'rk800')

		await expect(answer).resolves.toBe('ready')
		expect([links.length, nth(links, 1).closes, book.is_empty()]).toStrictEqual([2, 0, false])
	})

	// No recycle loop: a fresh preparer replaced would be no smaller.
	it('keeps the fresh one, which produced nothing, though it idles over the cap', () => {
		const links = swept(OVER)

		book.heard(nth(links, 1), { idle: true, held_bytes: OVER })
		book.heard(nth(links, 1), { idle: true, held_bytes: OVER })

		expect([links.length, nth(links, 0).closes, nth(links, 1).closes]).toStrictEqual([2, 1, 0])
	})

	it('recycles the fresh one once it has rendered, then keeps its fresh successor', () => {
		const links = swept(OVER)

		book.heard(nth(links, 1), { rendered: true })
		book.heard(nth(links, 1), { idle: true, held_bytes: OVER })
		book.heard(nth(links, 2), { idle: true, held_bytes: OVER })

		expect([links.length, nth(links, 1).closes, nth(links, 2).closes]).toStrictEqual([3, 1, 0])
	})

	it('keeps one idle under the cap until the board closes it as it leaves', () => {
		const links = swept(book.RECYCLE_BYTES)

		book.heard(nth(links, 0), { idle: true, held_bytes: book.RECYCLE_BYTES })
		expect([links.length, nth(links, 0).closes]).toStrictEqual([1, 0])
		book.close()

		expect([nth(links, 0).closes, book.is_empty()]).toStrictEqual([1, true])
	})
})

describe('run_board_sound_prepare_book — a preparer whose digest is not the board’s', () => {
	it('is gone: what it held fails, and the next ask starts another', async () => {
		const links = offered_each()
		const held = book.ask('rk800')

		book.heard(nth(links, 0), { mismatch: true })

		await expect(held).resolves.toBe('failed')
		expect([book.can_prepare(), book.is_empty()]).toStrictEqual([true, true])
		void book.ask('wopr')
		expect(links).toHaveLength(2)
	})
})

describe('run_board_sound_prepare_book — a preparer that cannot be started', () => {
	it('fails the ask whose start threw, and the next ask tries again', async () => {
		const starts = { count: 0 }

		book.offer(() => {
			starts.count += 1
			throw new Error('no worker')
		})

		await expect(book.ask('rk800')).resolves.toBe('failed')
		await expect(book.ask('wopr')).resolves.toBe('failed')
		expect([starts.count, book.is_empty(), book.can_prepare()]).toStrictEqual([2, true, true])
	})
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
		['queued', 'silent', 'failed'],
		['in_flight', 'silent', 'failed'],
		['ready', 'silent', 'ready'],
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
		expect(link.posted).toStrictEqual([{ id: 'rk800', theme: 'rk800' }])
		expect(book.status_of('rk800')).toBe('queued')
	})

	it('posts a queued theme again (to the front) but nothing for one in flight', () => {
		const link = offered()

		void book.ask('rk800')
		void book.ask('rk800')
		book.heard(link, { theme: 'rk800', event: 'start' })
		void book.ask('rk800')
		void book.ask('rk800')

		expect(link.posted).toHaveLength(2)
		expect(book.status_of('rk800')).toBe('in_flight')
	})

	it('answers every requester of a theme from its one production, and keeps no entry', async () => {
		const link = offered()
		const answers = [book.ask('wopr'), book.ask('wopr'), book.ask('wopr')]

		book.heard(link, { theme: 'wopr', event: 'start' })
		book.heard(link, { theme: 'wopr', event: 'done', renders: 5 })

		await expect(Promise.all(answers)).resolves.toStrictEqual(['ready', 'ready', 'ready'])
		expect(book.status_of('wopr')).toBe('missing')
	})
})

describe('run_board_sound_prepare_book.ask — answers per ask, and no preparer', () => {
	it('answers a part asked while its theme is in flight only by the part’s own production', async () => {
		const link = offered()
		const theme = book.ask('rk800')
		const part = run_board_sound_prepare_ask.part_ask('rk800', ['opening', 3000])

		book.heard(link, { id: 'rk800', theme: 'rk800', event: 'start' })
		const answer = book.ask(part)

		book.heard(link, { id: 'rk800', theme: 'rk800', event: 'done', renders: 3 })
		await expect(theme).resolves.toBe('ready')
		expect([book.status_of(part.id), link.posted.at(-1)]).toStrictEqual(['queued', part])
		answered(link, part.id)
		await expect(answer).resolves.toBe('ready')
	})

	it('posts one ask for a sound however many events ask for it', () => {
		const link = offered()
		const sound = { kind: 'row', letters: 7, text: 'abcdefg', key: '7' } as const
		const ask = run_board_sound_prepare_ask.sound_ask('rk800', sound)

		void book.ask(ask)
		book.heard(link, { id: ask.id, theme: 'rk800', event: 'start' })
		void book.ask(ask)
		void book.ask(ask)

		expect(link.posted).toStrictEqual([ask])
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

		book.heard(link, { theme: 'isac', event: 'start' })
		book.heard(link, { theme: 'isac', event: 'fail' })

		await expect(first).resolves.toBe('failed')
		expect(book.status_of('isac')).toBe('missing')
		void book.ask('isac')
		expect(link.posted).toHaveLength(2)
	})

	it('fails everything the preparer held when it is gone, and starts a new one on the next ask', async () => {
		const link = offered()
		const held = [book.ask('magi'), book.ask('ghost')]

		book.heard(link, { theme: 'magi', event: 'start' })
		book.gone(link)

		await expect(Promise.all(held)).resolves.toStrictEqual(['failed', 'failed'])
		expect(book.is_empty()).toBe(true)
		void book.ask('magi')
		expect(link.starts).toBe(2)
	})
})

describe('run_board_sound_prepare_book — the preparer closed once idle', () => {
	it('keeps an idle preparer while the board wants sounds, and closes it once the board wants none', () => {
		const link = offered()
		const wanted = { is_on: true }

		book.want(() => wanted.is_on)
		void book.ask('magi')
		answered(link, 'magi')
		expect([link.starts, link.closes]).toStrictEqual([1, 0])
		wanted.is_on = false
		void book.ask('flux')
		answered(link, 'flux')

		expect([link.starts, link.closes, book.is_empty()]).toStrictEqual([1, 1, true])
	})

	it('leaves an idle preparer open while an ask is on its way', () => {
		const link = offered()

		book.want(() => false)
		void book.ask('codec')
		book.heard(link, { idle: true })

		expect(link.closes).toBe(0)
		expect(book.is_empty()).toBe(false)
	})

	it('starts nothing until something is asked', () => {
		const link = offered()

		book.want(() => true)

		expect([link.starts, book.is_empty()]).toStrictEqual([0, true])
	})
})
