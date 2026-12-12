import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_prepare_book, type Link, type Timer } from './run-board-sound-prepare-book'

// A preparer that holds an entry and says nothing for `SILENCE_MS` is taken as hung: what it held fails
// once, it is closed and let go, and the next ask starts another. Any message of it puts the deadline
// off; nothing outstanding runs no deadline; a preparer no longer current is never failed by its own.
// The deadline runs on a timer the test drives: no time passes for real.

const book = run_board_sound_prepare_book
const { SILENCE_MS } = book

// An ask carries the codec SOUND slot, read from `JOSH_BOARD_CODEC_SOUND` at import: pinned to SOUND 1
// so a shell that picked another slot does not move these asks.
beforeEach(() => {
	run_board_sound_codec_variant.set_variant('1')
})

interface Deadline {
	fire: () => void
	ms: number
	is_cancelled: boolean
}

// A timer that only records the deadlines it was asked for.
function timer_of(deadlines: Array<Deadline>): Timer {
	return (fire, ms) => {
		const deadline: Deadline = { fire, ms, is_cancelled: false }

		deadlines.push(deadline)

		return () => {
			deadline.is_cancelled = true
		}
	}
}

interface FakeLink extends Link {
	posted: Array<unknown>
	closes: number
}

interface Preparers {
	links: Array<FakeLink>
	deadlines: Array<Deadline>
}

// A preparer that is a new link at each start, every link and every deadline kept.
function offered(): Preparers {
	const preparers: Preparers = { links: [], deadlines: [] }

	book.offer(() => {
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

// The deadlines still running.
function running(deadlines: ReadonlyArray<Deadline>): Array<Deadline> {
	return deadlines.filter((deadline) => !deadline.is_cancelled)
}

// The one deadline running fired, as its time is up.
function elapsed(deadlines: ReadonlyArray<Deadline>): void {
	const [deadline] = running(deadlines)

	deadline?.fire()
}

afterEach(() => {
	book.reset()
})

describe('run_board_sound_prepare_book — a preparer silent with work outstanding', () => {
	it('fails what it held once, closes it and starts another on the next ask', async () => {
		const { links, deadlines } = offered()
		const held = book.ask('rk800')

		book.heard(nth(links, 0), { theme: 'rk800', event: 'start' })
		expect(running(deadlines).map((deadline) => deadline.ms)).toStrictEqual([SILENCE_MS])
		elapsed(deadlines)
		// The same deadline again, as a late timer would: nothing more.
		nth(deadlines, 1).fire()

		await expect(held).resolves.toBe('failed')
		expect([nth(links, 0).closes, book.is_empty()]).toStrictEqual([1, true])
		void book.ask('rk800')
		expect([links.length, nth(links, 1).posted]).toStrictEqual([
			2,
			[{ id: 'rk800', theme: 'rk800', variant: '1' }],
		])
	})
})

describe('run_board_sound_prepare_book — the silence deadline put off', () => {
	it('is put off by any message of the current preparer, and not by a later ask', () => {
		const { links, deadlines } = offered()

		void book.ask('rk800')
		void book.ask('wopr')
		expect(deadlines).toHaveLength(1)
		book.heard(nth(links, 0), { rendered: true })
		book.heard(nth(links, 0), { theme: 'rk800', event: 'start' })

		expect([deadlines.length, running(deadlines)]).toStrictEqual([3, [nth(deadlines, 2)]])
	})
})

// A thread whose modules load past `SILENCE_MS` says it is loading each second
// (`run-board-sound-prepare-load.ts`): each beat puts the deadline off, so the load fails nothing.
describe('run_board_sound_prepare_book — a load longer than the silence', () => {
	it('fails nothing while the loading beats come, however long', () => {
		const { links, deadlines } = offered()

		void book.ask('rk800')

		for (let beat = 0; beat < SILENCE_MS; beat += 1000) {
			book.heard(nth(links, 0), { loading: true })
		}

		expect([
			running(deadlines).length,
			book.status_of('rk800'),
			nth(links, 0).closes,
		]).toStrictEqual([1, 'queued', 0])
		// The first ask's deadline, then a fresh one at each of the five beats, each replacing the last.
		expect(deadlines).toHaveLength(SILENCE_MS / 1000 + 1)
	})
})

describe('run_board_sound_prepare_book — no silence deadline', () => {
	it('runs none once every ask is answered, nor while a kept preparer idles', () => {
		const { links, deadlines } = offered()

		book.want(() => true)
		void book.ask('rk800')
		book.heard(nth(links, 0), { theme: 'rk800', event: 'start' })
		book.heard(nth(links, 0), { theme: 'rk800', event: 'done' })
		book.heard(nth(links, 0), { idle: true })
		book.heard(nth(links, 0), { rendered: true })

		expect([running(deadlines), nth(links, 0).closes]).toStrictEqual([[], 0])
	})

	it('leaves a later preparer be when one no longer current comes due', async () => {
		const { links, deadlines } = offered()
		const first = book.ask('rk800')
		const stale = nth(deadlines, 0)

		book.gone(nth(links, 0))
		await first
		void book.ask('wopr')
		stale.fire()

		expect([stale.is_cancelled, book.status_of('wopr'), nth(links, 1).closes]).toStrictEqual([
			true,
			'queued',
			0,
		])
	})
})
