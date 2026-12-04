import { afterEach, describe, expect, it } from 'vitest'
import type { Ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book, type Link, type Timer } from './run-board-sound-prepare-book'

// An effect's ask waits for its answer with no cap (`run-board-sound-wait.ts`), so an ask must never be
// lost or failed merely because the preparer idled or is still loading: an idle preparer is kept while
// the board wants sounds and answers the next ask, and a preparer still loading is kept alive by its
// loading beats, so the watchdog fires on none of it. The same holds for a preparer started ahead of
// any ask.

const book = run_board_sound_prepare_book
const { SILENCE_MS } = book
const LOAD_BEAT_MS = 1000
const ID = 'rk800:row:31'
const ASK: Ask = {
	id: ID,
	theme: 'rk800',
	sound: { kind: 'row', letters: 31, text: 'r', key: '31' },
}

interface FakeLink extends Link {
	posted: Array<unknown>
	closes: number
}

interface Deadline {
	fire: () => void
	due_ms: number
	is_cancelled: boolean
}

interface Preparers {
	links: Array<FakeLink>
	deadlines: Array<Deadline>
}

// The test's clock: the silence deadlines fall due on it as `advance` moves it.
const clock = { now_ms: 0 }

// A timer on the test's clock, every deadline it was asked for kept.
function timer_of(deadlines: Array<Deadline>): Timer {
	return (fire, ms) => {
		const deadline: Deadline = { fire, due_ms: clock.now_ms + ms, is_cancelled: false }

		deadlines.push(deadline)

		return () => {
			deadline.is_cancelled = true
		}
	}
}

// The deadlines still running.
function running(deadlines: ReadonlyArray<Deadline>): Array<Deadline> {
	return deadlines.filter((deadline) => !deadline.is_cancelled)
}

// The clock moved on by `ms`, each running deadline due by then fired.
function advance(deadlines: ReadonlyArray<Deadline>, ms: number): void {
	clock.now_ms += ms
	const due = running(deadlines).filter((deadline) => deadline.due_ms <= clock.now_ms)

	for (const deadline of due) deadline.fire()
}

function link_of(): FakeLink {
	const link: FakeLink = {
		posted: [],
		closes: 0,
		post: (message) => {
			link.posted.push(message)
		},
		close: () => {
			link.closes += 1
		},
	}

	return link
}

// A preparer that is a new link at each start, on a board that wants sounds.
function offered(): Preparers {
	const preparers: Preparers = { links: [], deadlines: [] }

	book.want(() => true)
	book.offer(() => {
		const link = link_of()

		preparers.links.push(link)

		return link
	}, timer_of(preparers.deadlines))

	return preparers
}

function nth<T>(list: ReadonlyArray<T>, index: number): T {
	const item = list[index]

	if (item === undefined) throw new Error(`nothing at ${String(index)}`)

	return item
}

// A first preparer that rendered, then idles.
function rendered_then_idle(links: ReadonlyArray<FakeLink>): void {
	book.ahead()
	book.heard(nth(links, 0), { rendered: true })
	book.heard(nth(links, 0), { idle: true })
}

// `link` loading for twice `SILENCE_MS` on the clock, a beat every `LOAD_BEAT_MS`, then the ask `ID`
// produced by it.
function loaded_then_answered(link: FakeLink, deadlines: ReadonlyArray<Deadline>): void {
	for (let beat = 0; beat <= 2 * SILENCE_MS; beat += LOAD_BEAT_MS) {
		advance(deadlines, LOAD_BEAT_MS)
		book.heard(link, { loading: true })
	}

	book.heard(link, { id: ID, event: 'start' })
	book.heard(link, { id: ID, event: 'done' })
}

afterEach(() => {
	book.reset()
})

describe('run_board_sound_prepare_book — an idle preparer on a board that wants sounds', () => {
	it('is kept after a render and answers the next ask through a long load', async () => {
		const { links, deadlines } = offered()

		rendered_then_idle(links)
		const answer = book.ask(ASK)

		loaded_then_answered(nth(links, 0), deadlines)

		await expect(answer).resolves.toBe('ready')
		expect([
			links.length,
			nth(links, 0).closes,
			nth(links, 0).posted,
			running(deadlines),
		]).toStrictEqual([1, 0, [ASK], []])
	})

	it('answers an ask that reached it before its idle was heard', async () => {
		const { links } = offered()

		book.ahead()
		book.heard(nth(links, 0), { rendered: true })
		const answer = book.ask(ASK)

		book.heard(nth(links, 0), { idle: true })
		book.heard(nth(links, 0), { id: ID, event: 'start' })
		book.heard(nth(links, 0), { id: ID, event: 'done' })

		await expect(answer).resolves.toBe('ready')
		expect([links.length, nth(links, 0).closes]).toStrictEqual([1, 0])
	})
})

describe('run_board_sound_prepare_book.ahead — a preparer started ahead of any ask', () => {
	it('starts one, watches no silence while it holds nothing, and answers the first ask', async () => {
		const { links, deadlines } = offered()

		book.ahead()
		book.ahead()
		const before = [links.length, deadlines.length]
		const answer = book.ask(ASK)

		loaded_then_answered(nth(links, 0), deadlines)

		await expect(answer).resolves.toBe('ready')
		expect([before, links.length, running(deadlines)]).toStrictEqual([[1, 0], 1, []])
	})
})
