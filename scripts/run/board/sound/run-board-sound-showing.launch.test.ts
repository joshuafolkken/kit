import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_showing } from './run-board-sound-showing'
import { run_board_sound_showing_fixture } from './run-board-sound-showing-fixture'

// A sound-on live board starts its sound preparer with its start, always: the start asks it for the
// theme it shows and its opening, whatever the store holds — one path — and waits for the answer, a
// stored theme's at once. The sound switched on starts one too; the sound off at the start, no theme
// shown, or a board offered no preparer (a browser, a served board, a test's) start none and wait for
// nothing. A failed answer or a preparer gone ends the wait, the failure told.

const book = run_board_sound_prepare_book
const fixture = run_board_sound_showing_fixture
const { KEYS, answer, offered, rendered_ahead, started, switch_ } = fixture
const THEME: Theme = 'wopr'

// A preparer whose starts are counted and whose posts are kept.
interface Counted {
	starts: number
	posted: Array<unknown>
	link: Link
}

function counted(): Counted {
	const counts: Counted = {
		starts: 0,
		posted: [],
		link: {
			post: (message) => {
				counts.posted.push(message)
			},
			close: () => undefined,
		},
	}

	book.offer(() => {
		counts.starts += 1

		return counts.link
	})

	return counts
}

beforeEach(() => {
	fixture.set_up()
})

afterEach(() => {
	fixture.tear_down()
})

describe('run_board_sound_showing — the preparer started with the board', () => {
	it.each([
		['a full store', true],
		['a missing theme', false],
	])('starts one at the start on %s, which asks and waits', (_name, is_stored) => {
		if (is_stored) rendered_ahead(THEME)
		const preparer = counted()
		const board = started({ value: THEME })

		for (let frame = 0; frame < 3; frame += 1) board.warm_theme()

		expect([preparer.starts, preparer.posted.length, board.is_waiting()]).toStrictEqual([
			1,
			2,
			true,
		])
	})
})

describe('run_board_sound_showing — the start’s wait ended', () => {
	it.each(['done', 'fail'] as const)('ends on the answer `%s`, a failure told', async (event) => {
		const preparer = offered()
		const board = started({ value: THEME })

		answer(preparer, THEME, event)
		await board.until_ready()
		board.warm_theme()

		expect([board.is_waiting(), board.failure() !== undefined]).toStrictEqual([
			false,
			event === 'fail',
		])
	})

	it('ends when the preparer is gone, the failure told', async () => {
		const preparer = offered()
		const board = started({ value: THEME })

		book.gone(preparer.link)
		await board.until_ready()

		expect([board.is_waiting(), board.failure()]).toStrictEqual([false, { from_ms: undefined }])
	})
})

describe('run_board_sound_showing — no preparer at the start', () => {
	it('starts none with the sound off, and one as it is switched on, its theme stored', () => {
		rendered_ahead(THEME)
		const preparer = counted()

		switch_.is_on = false
		const board = started({ value: THEME })

		board.warm_theme()
		const while_off = [preparer.starts, board.is_waiting()]

		switch_.is_on = true
		board.warm_theme()

		expect([while_off, preparer.starts]).toStrictEqual([[0, false], 1])
	})

	it('starts none where no theme is shown', () => {
		const preparer = counted()
		const board = run_board_sound_showing.readied(
			() => undefined,
			{ theme: undefined, warmed: undefined },
			{ keys: KEYS },
		)

		board.start(() => ({ waited: [], ahead: [] }))
		board.warm_theme()

		expect(preparer.starts).toBe(0)
	})

	it('fails the start at once on a board offered no preparer, its store full or not', async () => {
		rendered_ahead(THEME)
		const board = started({ value: THEME })

		await board.until_ready()
		board.warm_theme()

		expect([book.is_empty(), board.is_waiting(), board.failure()]).toStrictEqual([
			true,
			false,
			{ from_ms: undefined },
		])
	})
})
