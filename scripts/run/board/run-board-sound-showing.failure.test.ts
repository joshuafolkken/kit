import { setImmediate as turn } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_book } from './run-board-sound-prepare-book'
import { run_board_sound_showing_fixture, type Preparer } from './run-board-sound-showing-fixture'
import type { Theme } from './run-board-theme-defs'

// A failed preparation is told: a showing whose production failed — the store not writable or the
// production failing (the preparer's `fail`), the preparer gone, or silent past `SILENCE_MS` — gives
// the board a failure to tell of (`run-board-preparing.ts`); a dropped preparer, the sound off and a
// full store give none. The theme stays silent until it is shown again, which asks again.

const book = run_board_sound_prepare_book
const fixture = run_board_sound_showing_fixture
const { answer, offered, rendered_ahead, started, switch_ } = fixture
const THEMES = { first: 'rk800', stored: 'wopr' } as const

// A timer whose one deadline the test fires.
interface Clock {
	fire: () => void
}

function never_cancelled(): void {
	// A deadline the test fires stays due.
}

function clocked(): { clock: Clock; preparer: Preparer } {
	const clock: Clock = { fire: never_cancelled }
	const preparer = offered((fire) => {
		clock.fire = fire

		return never_cancelled
	})

	return { clock, preparer }
}

beforeEach(() => {
	fixture.set_up()
})

afterEach(() => {
	fixture.tear_down()
})

describe('run_board_sound_showing — a failure told', () => {
	const causes: ReadonlyArray<[string, (preparer: Preparer, clock: Clock) => void]> = [
		['its production failed', (preparer) => answer(preparer, THEMES.first, 'fail')],
		['the preparer is gone', (preparer) => book.gone(preparer.link)],
		['the preparer is silent', (_preparer, clock) => clock.fire()],
	]

	it.each(causes)('tells of it where %s, and stays silent', async (_name, failed) => {
		const { clock, preparer } = clocked()
		const board = started({ value: THEMES.first })

		failed(preparer, clock)
		await turn()
		board.warm_theme()

		expect([board.failure(), board.is_waiting(), board.is_first_showing()]).toStrictEqual([
			{ from_ms: undefined },
			false,
			false,
		])
	})
})

describe('run_board_sound_showing — no failure told', () => {
	it('tells of none for a dropped preparer, which renders on the board’s thread', async () => {
		const preparer = offered()
		const board = started({ value: THEMES.first })

		book.heard(preparer.link, { mismatch: true })
		await turn()

		expect([board.failure(), board.is_first_showing()]).toStrictEqual([undefined, true])
	})

	it('tells of none with the sound off, or on a full store', async () => {
		const preparer = offered()
		const failed = started({ value: THEMES.first })

		answer(preparer, THEMES.first, 'fail')
		await turn()
		switch_.is_on = false
		rendered_ahead(THEMES.stored)
		const full = started({ value: THEMES.stored })

		expect([failed.failure(), full.failure()]).toStrictEqual([undefined, undefined])
	})
})

describe('run_board_sound_showing — a failed theme shown again', () => {
	it('asks again, telling of nothing meanwhile, after a stored theme was shown between', async () => {
		const preparer = offered()
		const theme: { value: Theme } = { value: THEMES.first }
		const board = started(theme)

		answer(preparer, THEMES.first, 'fail')
		await turn()
		rendered_ahead(THEMES.stored)

		for (const shown of [THEMES.stored, THEMES.first]) {
			theme.value = shown
			board.warm_theme()
		}

		// The start's theme and opening, each its own ask, then the theme asked again.
		expect([preparer.posted.length, board.is_waiting(), board.failure()]).toStrictEqual([
			3,
			true,
			undefined,
		])
	})
})
