import { setImmediate as turn } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book } from './run-board-sound-prepare-book'
import type { Readied } from './run-board-sound-showing'
import { run_board_sound_showing_fixture, type Preparer } from './run-board-sound-showing-fixture'
import type { Theme } from './run-board-theme-defs'

// A failed preparation is told: a showing whose production failed — the store not writable or the
// production failing (the preparer's `fail`), the preparer gone, or silent past `SILENCE_MS` — gives
// the board a failure to tell of (`run-board-preparing.ts`); a dropped preparer, the sound off and a
// full store give none. The theme stays silent until it is shown again, which asks again.

const book = run_board_sound_prepare_book
const fixture = run_board_sound_showing_fixture
const { OPENING, OPENING_MS, answer, offered, opening_tone, rendered_ahead, started, switch_ } =
	fixture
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

const ENDING_MS = 600

// How many times the ask `id` reached the preparer.
function asks_of(preparer: Preparer, id: string): number {
	return preparer.posted.filter((message) => (message as { id?: unknown }).id === id).length
}

// The preparer's start and failure of the ask `id`.
function failed_ask(preparer: Preparer, id: string): void {
	book.heard(preparer.link, { id, event: 'start' })
	book.heard(preparer.link, { id, event: 'fail' })
}

// `theme` shown away from and back to: the stored theme between.
function shown_again(board: Readied, theme: { value: Theme }): void {
	const was = theme.value

	theme.value = THEMES.stored
	board.warm_theme()
	theme.value = was
	board.warm_theme()
}

// Each of `parts` resolved twice, as frames do.
function resolved(parts: ReadonlyArray<() => unknown>): void {
	for (const part of [...parts, ...parts]) part()
}

// The asks of the board's ending (its own part) and of the start's opening (a demo key's replay).
const ENDING_ID = run_board_sound_prepare_ask.part_ask(THEMES.first, ['ending', ENDING_MS]).id
const OPENING_ID = run_board_sound_prepare_ask.part_ask(THEMES.first, OPENING).id

function part_resolves(board: Readied): ReadonlyArray<() => unknown> {
	return [
		() => board.part('ending', ENDING_MS, opening_tone),
		() => board.part('opening', OPENING_MS, opening_tone, true),
	]
}

// How many times the ending's and the opening's asks reached the preparer.
function part_asks(preparer: Preparer): Array<number> {
	return [asks_of(preparer, ENDING_ID), asks_of(preparer, OPENING_ID)]
}

// A start whose theme is made ready and whose opening's ask failed, then the ending asked and failed:
// the board's ending and a demo key's opening each resolved twice after.
async function parts_failed(preparer: Preparer, theme: { value: Theme }): Promise<Readied> {
	const board = started(theme)
	const parts = part_resolves(board)

	failed_ask(preparer, OPENING_ID)
	answer(preparer, THEMES.first, 'done')
	await turn()
	resolved(parts)
	failed_ask(preparer, ENDING_ID)
	await turn()
	resolved(parts)

	return board
}

describe('run_board_sound_showing — a part whose ask failed', () => {
	it('is asked once more as its theme is shown again, and not before', async () => {
		const preparer = offered()
		const theme: { value: Theme } = { value: THEMES.first }
		const board = await parts_failed(preparer, theme)
		const before = part_asks(preparer)

		// The theme between stored, its parts not.
		fixture.theme_rendered_ahead(THEMES.stored)
		shown_again(board, theme)
		resolved(part_resolves(board))

		expect([before, part_asks(preparer)]).toStrictEqual([
			[1, 1],
			[2, 2],
		])
	})
})

// A frame of the board with the sound switched to `is_on`: its ending resolved. (Switched on, the
// theme's showing is asked afresh, and a demo key's part in a showing not yet ready resolves as on a
// board without a preparer, so the board's own part is the one followed.)
function frame_with_sound(board: Readied, is_on: boolean): void {
	switch_.is_on = is_on
	board.warm_theme()
	board.part('ending', ENDING_MS, opening_tone)
}

describe('run_board_sound_showing — a part whose ask failed, the sound switched off and on', () => {
	it('is asked once more as the sound comes back on, not while off, and not per frame', async () => {
		const preparer = offered()
		const board = await parts_failed(preparer, { value: THEMES.first })
		const asks: Array<number> = [asks_of(preparer, ENDING_ID)]

		for (const is_on of [false, false, true, true, true]) {
			frame_with_sound(board, is_on)
			asks.push(asks_of(preparer, ENDING_ID))
		}

		expect(asks).toStrictEqual([1, 1, 1, 2, 2, 2])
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
