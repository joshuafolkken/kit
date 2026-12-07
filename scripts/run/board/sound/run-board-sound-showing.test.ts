import { setImmediate as turn } from 'node:timers/promises'
import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book } from './run-board-sound-prepare-book'
import { run_board_sound_showing_fixture, type Preparer } from './run-board-sound-showing-fixture'
import type { Note } from './run-board-sound-synth'
import { run_board_sound_wav } from './run-board-sound-wav'

// A theme's showing where a preparer renders for the board: the board's thread synthesizes nothing,
// a showing that lacks its sounds asks the preparer once and waits under the mark, a full store asks
// nothing and waits for nothing, the sound switch off prepares nothing and switching it on is a
// showing like any other, and a failed production is asked again by the next showing. A theme's
// first-showing sounds are stood in for by one short tone in a scratch store.

const book = run_board_sound_prepare_book
const fixture = run_board_sound_showing_fixture
const { answer, offered, switch_ } = fixture
const THEMES_SHOWN = { first: 'rk800', second: 'wopr' } as const
// Its theme's first showing alone: no part's sound is stored with it.
const rendered_ahead = fixture.theme_rendered_ahead
const shown_board = fixture.shown

beforeEach(() => {
	fixture.set_up()
})

afterEach(() => {
	fixture.tear_down()
})

describe('run_board_sound_showing — a showing the store lacks', () => {
	it('asks the preparer once over many frames, waits under the mark, and renders nothing', () => {
		const preparer = offered()
		const renders = run_board_sound_wav.render_count()
		const board = shown_board({ value: THEMES_SHOWN.first })

		for (let frame = 0; frame < 5; frame += 1) board.warm_theme()

		expect(board.preparing()).toBe(true)
		expect(board.is_waiting()).toBe(true)
		expect(preparer.posted).toHaveLength(1)
		expect(run_board_sound_wav.render_count()).toBe(renders)
	})

	it('is ready once the preparer is done, reading what it wrote and rendering nothing', async () => {
		const preparer = offered()
		const board = shown_board({ value: THEMES_SHOWN.first })

		board.warm_theme()
		rendered_ahead(THEMES_SHOWN.first)
		const renders = run_board_sound_wav.render_count()

		answer(preparer, THEMES_SHOWN.first, 'done')
		await board.until_ready()
		board.warm_theme()

		expect([board.is_waiting(), board.preparing()]).toStrictEqual([false, false])
		expect(run_board_sound_wav.render_count()).toBe(renders)
	})
})

// `theme` shown, then another, then it again: three showings.
function shown_again(board: ReturnType<typeof shown_board>, theme: { value: Theme }): void {
	theme.value = THEMES_SHOWN.second
	board.warm_theme()
	theme.value = THEMES_SHOWN.first
	board.warm_theme()
}

describe('run_board_sound_showing — the mark’s probe on a stored showing', () => {
	it('asks the probe until the showing is made ready, and a probe asks nothing of the preparer', () => {
		const preparer = offered()
		const board = shown_board({ value: THEMES_SHOWN.first })

		expect(board.is_first_showing()).toBe(true)
		expect(run_board_sound_wav.would_render(() => board.warm_theme())).toBe(true)
		expect(preparer.posted).toHaveLength(0)
		rendered_ahead(THEMES_SHOWN.first)
		board.warm_theme()
		expect(board.is_first_showing()).toBe(false)
	})
})

describe('run_board_sound_showing — a switch away from a waiting showing', () => {
	it('shows no mark for a stored theme switched to while another still waits', () => {
		offered()
		rendered_ahead(THEMES_SHOWN.second)
		const theme: { value: Theme } = { value: THEMES_SHOWN.first }
		const board = shown_board(theme)

		board.warm_theme()
		theme.value = THEMES_SHOWN.second

		expect(board.is_waiting()).toBe(false)
	})
})

describe('run_board_sound_showing — a failed production', () => {
	it('is silent and unmarked after a failed production, and asks again on its next showing', async () => {
		const preparer = offered()
		const theme: { value: Theme } = { value: THEMES_SHOWN.first }
		const board = shown_board(theme)

		board.warm_theme()
		answer(preparer, theme.value, 'fail')
		await turn()
		board.warm_theme()

		expect([
			board.is_waiting(),
			board.is_first_showing(),
			run_board_sound_wav.is_holding(),
		]).toStrictEqual([false, false, true])
		shown_again(board, theme)
		expect(preparer.posted).toHaveLength(3)
	})
})

const PART_MS = fixture.OPENING_MS
const PART_TONE: ReadonlyArray<Note> = [{ pitch: 'C5', ms: 7, wave: 'sine' }]
// A part's sound of `PART_MS` the showing resolves: one tone of its own.
const part_tone = fixture.opening_tone

// A showing of `theme` the preparer made ready.
async function prepared_showing(
	preparer: Preparer,
	theme: Theme,
): Promise<ReturnType<typeof shown_board>> {
	const board = shown_board({ value: theme })

	board.warm_theme()
	rendered_ahead(theme)
	answer(preparer, theme, 'done')
	await board.until_ready()
	board.warm_theme()

	return board
}

describe('run_board_sound_showing — a part of a new length in a prepared showing', () => {
	it('asks the preparer for it once, skips it meanwhile, and plays it once it is stored', async () => {
		const preparer = offered()
		const board = await prepared_showing(preparer, THEMES_SHOWN.first)
		const renders = run_board_sound_wav.render_count()
		const asked = preparer.posted.length
		const skipped = [1, 2].map(() => board.part('ending', PART_MS, part_tone))

		expect([skipped, run_board_sound_wav.render_count()]).toStrictEqual([
			[undefined, undefined],
			renders,
		])
		expect(preparer.posted.slice(asked)).toStrictEqual([
			run_board_sound_prepare_ask.part_ask(THEMES_SHOWN.first, ['ending', PART_MS]),
		])
		// The preparer's render of the part, outside the board's hold.
		run_board_sound_wav.withhold(() => false)
		const stored = part_tone()

		expect(board.part('ending', PART_MS, part_tone)).toBe(stored)
	})
})

// The opening at another length: a sound of its own.
function resized_tone(): string | undefined {
	return run_board_sound_wav.cached_wav('fixture-resized', PART_TONE)
}

// A board showing `theme`, its showing made ready from the store.
function warmed_board(theme: Theme): ReturnType<typeof shown_board> {
	const board = shown_board({ value: theme })

	board.warm_theme()

	return board
}

// The owner's rule (only the preparer synthesizes): the launch's opening is held as any part is — the
// start asked for it with its theme and waited — so one not stored sounds nothing, and is asked of the
// preparer; nothing is rendered here.
describe('run_board_sound_showing — the launch’s opening at a size not stored', () => {
	it('holds it, renders nothing here, and asks the preparer for it once', () => {
		const preparer = offered()

		rendered_ahead(THEMES_SHOWN.first)
		const board = warmed_board(THEMES_SHOWN.first)
		const renders = run_board_sound_wav.render_count()
		const played = board.part('opening', PART_MS + 1, resized_tone)
		const again = board.part('opening', PART_MS + 1, resized_tone)

		expect([played, again, run_board_sound_wav.render_count() - renders]).toStrictEqual([
			undefined,
			undefined,
			0,
		])
		expect(preparer.posted).toStrictEqual([
			run_board_sound_prepare_ask.part_ask(THEMES_SHOWN.first, ['opening', PART_MS + 1]),
		])
	})

	it('plays the launch’s opening the start had made ready', () => {
		offered()
		rendered_ahead(THEMES_SHOWN.first)
		const board = warmed_board(THEMES_SHOWN.first)

		// The preparer's render of the opening the start waited for, outside the board's hold.
		run_board_sound_wav.withhold(() => false)
		const stored = part_tone()

		expect(board.part('opening', PART_MS, part_tone)).toBe(stored)
	})
})

describe('run_board_sound_showing — a full store, and the sound switch', () => {
	it('asks nothing and waits for nothing where the store holds the showing', () => {
		const preparer = offered()

		rendered_ahead(THEMES_SHOWN.first)
		const renders = run_board_sound_wav.render_count()
		const board = shown_board({ value: THEMES_SHOWN.first })

		expect(board.preparing()).toBe(false)
		board.warm_theme()
		expect(board.is_waiting()).toBe(false)
		expect(preparer.posted).toHaveLength(0)
		expect(run_board_sound_wav.render_count()).toBe(renders)
		expect(book.is_empty()).toBe(true)
	})

	it('prepares nothing and shows no mark with the sound off, and asks as it turns on', () => {
		const preparer = offered()
		const board = shown_board({ value: THEMES_SHOWN.first })

		switch_.is_on = false
		board.warm_theme()
		expect(board.preparing()).toBe(false)
		expect(preparer.posted).toHaveLength(0)
		switch_.is_on = true
		board.warm_theme()
		expect(board.is_waiting()).toBe(true)
		expect(preparer.posted).toHaveLength(1)
	})
})

// A sound no preparer made, resolved as the board's thread would.
function never_made(): string | undefined {
	return run_board_sound_wav.cached_wav('never-made', PART_TONE)
}

describe('run_board_sound_showing — the board’s thread never synthesizes', () => {
	it('resolves no sound the store lacks once a board is readied, its showing made ready or not', async () => {
		const preparer = offered()
		const board = shown_board({ value: THEMES_SHOWN.first })
		const renders = run_board_sound_wav.render_count()
		const unready = never_made()

		answer(preparer, THEMES_SHOWN.first, 'done')
		await board.until_ready()
		board.warm_theme()

		expect([unready, never_made(), run_board_sound_wav.render_count()]).toStrictEqual([
			undefined,
			undefined,
			renders,
		])
	})

	it('voices the shown theme for its events’ waits only once its showing is made ready', async () => {
		const preparer = offered()
		const board = shown_board({ value: THEMES_SHOWN.first })

		board.warm_theme()
		const while_asked = board.voiced()

		rendered_ahead(THEMES_SHOWN.first)
		answer(preparer, THEMES_SHOWN.first, 'done')
		await board.until_ready()
		board.warm_theme()

		expect([while_asked, board.voiced()]).toStrictEqual([undefined, THEMES_SHOWN.first])
	})
})
