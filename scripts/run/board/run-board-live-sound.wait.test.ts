import { setImmediate as turn } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_live_sound } from './run-board-live-sound'
import { run_board_sound_desk } from './sound/run-board-sound-desk'
import { run_board_sound_prepare_ask } from './sound/run-board-sound-prepare-ask'
import { run_board_sound_prepare_book } from './sound/run-board-sound-prepare-book'
import type { Readied } from './sound/run-board-sound-showing'
import {
	run_board_sound_showing_fixture,
	type Preparer,
} from './sound/run-board-sound-showing-fixture'
import type { TypingSound } from './sound/run-board-sound-typing'
import { run_board_theme_opening_ms } from './theme/run-board-theme-opening-ms'

// The start after a new build, where a preparer renders the theme's sounds: the loading box stays until
// the preparer answers for the theme and its opening on this screen — ready, failed, or gone — and
// for no length of time alone. Its opening, asked with the theme, plays on that first start; a full
// store asks nothing and waits for nothing.

const book = run_board_sound_prepare_book
const fixture = run_board_sound_showing_fixture
const { OPENING, OPENING_MS, answer, offered, opening_tone, rendered_ahead, started } = fixture
const THEME = 'rk800'
// A whole turn of the event loop, many times over: time for any wait that would end to end.
const TURNS = 20

// A start in progress: its showings, whether it ended, and the time its sleeps were asked for — the
// start once slept its cap, and went on.
interface Start {
	readied: Readied
	ended: { value: boolean; slept_ms: number }
}

function trill_of(readied: Readied): TypingSound {
	return {
		set: () => undefined,
		stop: () => undefined,
		preparing: readied.preparing,
		warm_theme: readied.warm_theme,
		is_waiting: readied.is_waiting,
		until_ready: readied.until_ready,
		failure: readied.failure,
	}
}

// The board started under `THEME`, its `ready` run on a clock whose every sleep ends at once.
function start_of(): Start {
	const readied = started({ value: THEME })
	const ended = { value: false, slept_ms: 0 }
	const board = {
		typing_sound: trill_of(readied),
		sleep: async (ms: number) => {
			ended.slept_ms += ms
			await turn()
		},
		write: () => undefined,
	}

	void (async () => {
		await run_board_live_sound.ready(board, fixture.KEYS, undefined)
		ended.value = true
	})()

	return { readied, ended }
}

// A terminal's screen, for the opening asked on it.
const SIZE = { rows: 24, columns: 80 }

// The live board's own trill under `THEME`, on `SIZE`, its clock's sleeps ending at once.
function live_trill(): TypingSound | undefined {
	return run_board_live_sound.trill_of(
		{
			typing_sound: { set: () => undefined, stop: () => undefined },
			player: undefined,
			size: () => SIZE,
		},
		fixture.KEYS,
		() => THEME,
	)
}

async function turned(left = TURNS): Promise<void> {
	if (left === 0) return
	await turn()
	await turned(left - 1)
}

beforeEach(() => {
	fixture.set_up()
})

afterEach(() => {
	fixture.tear_down()
})

describe('run_board_live_sound.ready — the start waits on the preparer alone', () => {
	it('does not end while the preparer works on, past what was once its cap', async () => {
		const preparer = offered()
		const { ended } = start_of()

		book.heard(preparer.link, { theme: THEME, event: 'start' })
		book.heard(preparer.link, { rendered: true })
		await turned()

		expect(ended).toStrictEqual({ value: false, slept_ms: 0 })
	})

	const outcomes: ReadonlyArray<[string, (preparer: Preparer) => void, boolean]> = [
		['ready', (preparer) => answer(preparer, THEME, 'done'), false],
		['failed', (preparer) => answer(preparer, THEME, 'fail'), true],
		['mismatched', (preparer) => book.heard(preparer.link, { mismatch: true }), true],
	]

	it.each(outcomes)('ends once the preparer answers %s', async (_name, answered, is_told) => {
		const preparer = offered()
		const { ended, readied } = start_of()

		answered(preparer)
		await turned()

		expect([ended.value, readied.failure() !== undefined]).toStrictEqual([true, is_told])
	})
})

// The opening's ask's id, as the start posted it with its theme.
const OPENING_ID = run_board_sound_prepare_ask.part_ask(THEME, OPENING).id

// The preparer's start and end of the ask `id`.
function produced(preparer: Preparer, id: string): void {
	book.heard(preparer.link, { id, event: 'start' })
	book.heard(preparer.link, { id, event: 'done' })
}

// A preparer idling between the opening's answer and the theme's: it is not closed while the theme is
// outstanding, and the start ends on those two answers alone.
describe('run_board_live_sound.ready — an idle between the two answers', () => {
	it('neither ends the start nor closes the preparer; the theme’s answer ends it', async () => {
		const preparer = offered()
		const { ended } = start_of()

		produced(preparer, OPENING_ID)
		book.heard(preparer.link, { idle: true })
		await turned()
		expect([ended.value, preparer.closes, book.status_of(THEME)]).toStrictEqual([
			false,
			0,
			'queued',
		])
		produced(preparer, THEME)
		await turned()

		expect(ended.value).toBe(true)
	})
})

describe('run_board_live_sound.ready — the start’s opening', () => {
	it('is asked with the theme, waited for, and played on the first start', async () => {
		const preparer = offered()
		const { ended, readied } = start_of()

		expect(preparer.posted).toStrictEqual([
			run_board_sound_prepare_ask.theme_ask(THEME),
			run_board_sound_prepare_ask.part_ask(THEME, OPENING),
		])
		rendered_ahead(THEME)
		answer(preparer, THEME, 'done')
		await turned()
		const stored = opening_tone()

		expect(ended.value).toBe(true)
		expect(readied.part('opening', OPENING_MS, opening_tone)).toBe(stored)
		// The theme and its opening, each its own ask; nothing asked again once they are stored.
		expect(preparer.posted).toHaveLength(2)
	})

	// One path at the start: a full store asks and waits as a missing theme does, answered at once.
	it('asks for the theme and its opening on a full store too, and waits for the answer', async () => {
		const preparer = offered()

		rendered_ahead(THEME)
		const parts = vi.fn(() => ({ waited: [OPENING], ahead: [] }))
		const readied = started({ value: THEME }, parts)
		const asked = [parts.mock.calls.length, preparer.posted.length, readied.is_waiting()]

		answer(preparer, THEME, 'done')
		await readied.until_ready()

		expect([asked, readied.is_waiting()]).toStrictEqual([[1, 2, true], false])
	})
})

// The live board's own trill where a preparer renders: it asks for this screen's opening beside the
// theme, carries the waits an effect holds on, hands a key's part to the gate as a key's, and its
// leaving closes the preparer it kept.
describe('run_board_live_sound.trill_of — a board a preparer renders for', () => {
	it('asks for this screen’s opening beside the theme as the trill is made, then its ending ahead', () => {
		const preparer = offered()

		live_trill()
		const { waited, ahead } = run_board_theme_opening_ms.start_parts(THEME, SIZE)
		const asks = [...waited, ...ahead].map((part) =>
			run_board_sound_prepare_ask.part_ask(THEME, part),
		)

		expect([waited.map(([name]) => name), ahead.map(([name]) => name)]).toStrictEqual([
			['opening'],
			['ending'],
		])
		expect(preparer.posted).toStrictEqual([run_board_sound_prepare_ask.theme_ask(THEME), ...asks])
	})

	it('carries the waits an effect holds on for its sound', () => {
		offered()
		const trill = live_trill()

		expect([typeof trill?.wait_event, typeof trill?.wait_part]).toStrictEqual([
			'function',
			'function',
		])
	})

	it('closes the preparer it kept as the board leaves', () => {
		const preparer = offered()

		live_trill()
		run_board_live_sound.leave_with(undefined, [])

		expect(preparer.closes).toBe(1)
	})

	// joshuafolkken/kit#9785: a later file in a shared worker otherwise sounds through the real player.
	it('leaves no trill on the host desk once the fixture is torn down', () => {
		offered()
		live_trill()
		fixture.tear_down()

		expect(run_board_sound_desk.desk_of().trills.size).toBe(0)
	})
})
