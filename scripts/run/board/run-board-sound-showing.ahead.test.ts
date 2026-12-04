import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_showing } from './run-board-sound-showing'
import { run_board_sound_showing_fixture } from './run-board-sound-showing-fixture'
import type { Theme } from './run-board-theme-defs'

// A live board that voices a theme starts its sound preparer ahead of any ask once a frame is written
// (`prepare_ahead`), never as its showings are made — before its first frame — so the first effect to
// ask finds a loaded thread; it asks nothing then. Once per turn to wanting one: the sound switched on
// again starts one; the sound off, no theme shown, or a board offered no preparer (a browser, a served
// board, a test's) start none.

const book = run_board_sound_prepare_book
const fixture = run_board_sound_showing_fixture
const { KEYS, rendered_ahead, started, switch_ } = fixture
const THEME: Theme = 'wopr'

// A preparer whose starts are counted and whose posts are kept.
interface Counted {
	starts: number
	posted: Array<unknown>
}

function counted(): Counted {
	const counts: Counted = { starts: 0, posted: [] }
	const link: Link = {
		post: (message) => {
			counts.posted.push(message)
		},
		close: () => undefined,
	}

	book.offer(() => {
		counts.starts += 1

		return link
	})

	return counts
}

beforeEach(() => {
	fixture.set_up()
	rendered_ahead(THEME)
})

afterEach(() => {
	fixture.tear_down()
})

describe('run_board_sound_showing.prepare_ahead — a board whose shown theme is stored', () => {
	it('starts none before its first frame, then one after it that has asked nothing', () => {
		const preparer = counted()
		const board = started({ value: THEME })
		const before = preparer.starts

		board.prepare_ahead()
		board.prepare_ahead()

		expect([before, preparer.starts, preparer.posted]).toStrictEqual([0, 1, []])
	})

	it('starts none while the sound is off, and one as it is switched on', () => {
		const preparer = counted()
		const board = started({ value: THEME })

		switch_.is_on = false
		board.prepare_ahead()
		const while_off = preparer.starts

		switch_.is_on = true
		board.prepare_ahead()

		expect([while_off, preparer.starts]).toStrictEqual([0, 1])
	})

	it('starts none where no theme is shown', () => {
		const preparer = counted()
		const board = run_board_sound_showing.readied(
			() => undefined,
			{ theme: undefined, warmed: undefined },
			{ keys: KEYS },
		)

		board.prepare_ahead()

		expect(preparer.starts).toBe(0)
	})

	it('starts none on a board offered no preparer', () => {
		const board = started({ value: THEME })

		board.prepare_ahead()

		expect(book.is_empty()).toBe(true)
	})
})
