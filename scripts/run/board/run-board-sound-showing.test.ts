import { setImmediate as turn } from 'node:timers/promises'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { KeyReading } from './run-board-keys'
import { run_board_sound_player } from './run-board-sound-player'
import { run_board_sound_prepare } from './run-board-sound-prepare'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_showing, type Voice } from './run-board-sound-showing'
import { run_board_sound_store } from './run-board-sound-store'
import type { Note } from './run-board-sound-synth'
import { run_board_sound_wav } from './run-board-sound-wav'
import type { Theme } from './run-board-theme-defs'

// A theme's showing where a preparer renders for the board: the board's thread synthesizes nothing,
// a showing that lacks its sounds asks the preparer once and waits under the mark, a full store asks
// nothing and waits for nothing, the sound switch off prepares nothing and switching it on is a
// showing like any other, and a failed production is asked again by the next showing. A theme's
// first-showing sounds are stood in for by one short tone in a scratch store.

const book = run_board_sound_prepare_book
const create_directory = temporary_directory()
const TONE: ReadonlyArray<Note> = [{ pitch: 'A4', ms: 5, wave: 'sine' }]
const THEMES_SHOWN = { first: 'rk800', second: 'wopr' } as const
const switch_ = { is_on: true }
const KEYS: KeyReading = { folded: undefined, sound: () => switch_.is_on }

// The first-showing sound a theme's showing resolves: one tone named by its theme.
function tone_of(theme: Theme): string | undefined {
	return run_board_sound_wav.cached_wav(`fixture-${theme}`, TONE)
}

// The preparer's thread made to have rendered `theme`: its tone written, outside the board's hold.
function rendered_ahead(theme: Theme): void {
	run_board_sound_wav.withhold(() => false)
	tone_of(theme)
}

interface Preparer {
	posted: Array<unknown>
}

// The link of the preparer last offered, its messages heard as its own.
const offer: { link: Link } = { link: { post: () => undefined, close: () => undefined } }

// The preparer's messages for one production of `theme`: its start, then its end.
function answer(theme: Theme, event: 'done' | 'fail'): void {
	book.heard(offer.link, { theme, event: 'start' })
	book.heard(offer.link, { theme, event })
}

function offered(): Preparer {
	const preparer: Preparer = { posted: [] }

	offer.link = {
		post: (message) => {
			preparer.posted.push(message)
		},
		close: () => undefined,
	}
	book.offer(() => offer.link)

	return preparer
}

function shown_board(theme: { value: Theme }): ReturnType<typeof run_board_sound_showing.readied> {
	const voice: Voice = { theme: theme.value, warmed: undefined }

	return run_board_sound_showing.readied(() => theme.value, voice, { keys: KEYS })
}

beforeEach(() => {
	vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(create_directory('josh-showing-'))
	vi.spyOn(run_board_sound_prepare, 'first_showing').mockImplementation((theme) => [tone_of(theme)])
	vi.spyOn(run_board_sound_player, 'prepare').mockImplementation(() => undefined)
	switch_.is_on = true
})

afterEach(() => {
	book.reset()
	run_board_sound_wav.withhold(() => false)
	vi.restoreAllMocks()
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
		offered()
		const board = shown_board({ value: THEMES_SHOWN.first })

		board.warm_theme()
		rendered_ahead(THEMES_SHOWN.first)
		const renders = run_board_sound_wav.render_count()

		answer(THEMES_SHOWN.first, 'done')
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
		answer(theme.value, 'fail')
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

const PART_MS = 500
const PART_TONE: ReadonlyArray<Note> = [{ pitch: 'C5', ms: 7, wave: 'sine' }]

// An opening's sound of `PART_MS` the showing resolves: one tone of its own.
function part_tone(): string | undefined {
	return run_board_sound_wav.cached_wav('fixture-opening', PART_TONE)
}

// A showing of `theme` the preparer made ready.
async function prepared_showing(theme: Theme): Promise<ReturnType<typeof shown_board>> {
	const board = shown_board({ value: theme })

	board.warm_theme()
	rendered_ahead(theme)
	answer(theme, 'done')
	await board.until_ready()
	board.warm_theme()

	return board
}

describe('run_board_sound_showing — a part of a new length in a prepared showing', () => {
	it('asks the preparer for it once, skips it meanwhile, and plays it once it is stored', async () => {
		const preparer = offered()
		const board = await prepared_showing(THEMES_SHOWN.first)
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

// The owner's decision: a stored theme launched at a screen size whose opening is not stored plays its
// opening on that start, rendered here under the loading box as on a board without a preparer.
describe('run_board_sound_showing — the launch’s opening at a new size', () => {
	it('renders it here once and plays it; a probe first consumes nothing; later openings are held', () => {
		const preparer = offered()

		rendered_ahead(THEMES_SHOWN.first)
		const board = warmed_board(THEMES_SHOWN.first)
		const renders = run_board_sound_wav.render_count()
		const probed = run_board_sound_wav.would_render(() => board.part('opening', PART_MS, part_tone))
		const played = board.part('opening', PART_MS, part_tone)
		const resized = board.part('opening', PART_MS + 1, resized_tone)

		expect([probed, played === part_tone(), resized]).toStrictEqual([true, true, undefined])
		expect(run_board_sound_wav.render_count() - renders).toBe(1)
		expect(preparer.posted).toStrictEqual([
			run_board_sound_prepare_ask.part_ask(THEMES_SHOWN.first, ['opening', PART_MS + 1]),
		])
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
