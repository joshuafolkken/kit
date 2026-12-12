import { rmSync } from 'node:fs'
import type { KeyReading } from '#scripts/run/board/run-board-keys'
import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_name } from './run-board-sound-name'
import { run_board_sound_player } from './run-board-sound-player'
import { run_board_sound_prepare } from './run-board-sound-prepare'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'
import { run_board_sound_showing, type Voice } from './run-board-sound-showing'
import { run_board_sound_store } from './run-board-sound-store'
import { run_board_sound_wav, type SampledSound } from './run-board-sound-wav'

// A showing whose stored sounds are no longer what the board took them for: a theme's files deleted by
// another board's size cap after this board last used them a day ago is asked of the preparer, never
// rendered on the board's thread; and a board whose preparer runs other code (another sources digest),
// or whose thread could not run, leaves the showing silent with its failure told. A theme's
// first-showing sound is stood in for by one short sampled tone in a scratch store.

const book = run_board_sound_prepare_book
const create_directory = temporary_directory()
const KEYS: KeyReading = { folded: undefined, sound: () => true }
const SAMPLES = Int16Array.from([1, 2, 3])
const RATE = 8000
const THEMES_SHOWN = { first: 'rk800', second: 'wopr' } as const

function sampled(theme: Theme): SampledSound {
	return { name: `fixture-${theme}`, key: 'tone', sample_rate: RATE, render: () => SAMPLES }
}

// The first-showing sound a theme's showing resolves: one tone named by its theme.
function tone_of(theme: Theme): string | undefined {
	return run_board_sound_wav.resolved_samples(sampled(theme))
}

interface Preparer {
	link: Link
	posted: Array<unknown>
}

function offered(): Preparer {
	const posted: Array<unknown> = []
	const link: Link = {
		post: (message) => {
			posted.push(message)
		},
		close: () => undefined,
	}

	book.offer(() => link)

	return { link, posted }
}

function shown_board(theme: { value: Theme }): ReturnType<typeof run_board_sound_showing.readied> {
	const voice: Voice = { theme: theme.value, warmed: undefined }

	return run_board_sound_showing.readied(() => theme.value, voice, { keys: KEYS })
}

beforeEach(() => {
	vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(create_directory('josh-showing-stale-'))
	vi.spyOn(run_board_sound_prepare, 'first_showing').mockImplementation((theme) => [tone_of(theme)])
	vi.spyOn(run_board_sound_player, 'prepare').mockImplementation(() => undefined)
})

afterEach(() => {
	book.reset()
	run_board_sound_wav.withhold(() => false)
	vi.restoreAllMocks()
})

interface Switched {
	theme: { value: Theme }
	board: ReturnType<typeof shown_board>
}

// Both themes' tones stored, then a board showing the first and switching to the second.
function switched_away(preparer: Preparer): Switched {
	const files = [tone_of(THEMES_SHOWN.first), tone_of(THEMES_SHOWN.second)]
	const theme: { value: Theme } = { value: THEMES_SHOWN.first }
	const board = shown_board(theme)

	board.warm_theme()
	theme.value = THEMES_SHOWN.second
	board.warm_theme()
	expect([files.every(Boolean), preparer.posted]).toStrictEqual([true, []])

	return { theme, board }
}

// The first theme's tone deleted, as another board's size cap deletes a file no board used for a day,
// and the clock moved on two days.
function pruned_since(): void {
	rmSync(tone_of(THEMES_SHOWN.first) ?? '')
	vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * run_board_sound_name.IN_USE_MS)
}

// The preparer's answer for the first theme — done, though its tone is still missing — and the
// showing warmed over several frames after it.
async function answered_ready(preparer: Preparer, board: Switched['board']): Promise<void> {
	book.heard(preparer.link, { theme: THEMES_SHOWN.first, event: 'start' })
	book.heard(preparer.link, { theme: THEMES_SHOWN.first, event: 'done', renders: 0 })
	await board.until_ready()

	for (let frame = 0; frame < 3; frame += 1) board.warm_theme()
}

describe('run_board_sound_showing — a stored theme pruned since the board last used it', () => {
	it('asks the preparer for it once and renders nothing on the board’s thread', async () => {
		const preparer = offered()
		const { theme, board } = switched_away(preparer)
		const renders = run_board_sound_wav.render_count()

		pruned_since()
		theme.value = THEMES_SHOWN.first
		board.warm_theme()

		expect([board.is_waiting(), preparer.posted.length]).toStrictEqual([true, 1])
		expect(run_board_sound_wav.render_count()).toBe(renders)
		await answered_ready(preparer, board)
		expect([board.is_waiting(), preparer.posted.length]).toStrictEqual([false, 1])
	})
})

// A thread that errors as soon as the board listens to it: one whose modules could not load.
function failed_to_load(link: Link): void {
	run_board_sound_prepare_thread.listened(
		{
			on: (event, listener) => {
				if (event === 'error') listener(new Error('ERR_MODULE_NOT_FOUND'))
			},
		},
		link,
	)
}

describe('run_board_sound_showing — a preparer that cannot serve the board', () => {
	it.each<[string, (link: Link) => void]>([
		['running other code', (link) => book.heard(link, { mismatch: true })],
		['whose thread could not run', failed_to_load],
	])(
		'%s fails the showing: silent, its failure told, nothing rendered on the board’s thread',
		async (_name, ended) => {
			const preparer = offered()
			const board = shown_board({ value: THEMES_SHOWN.first })
			const renders = run_board_sound_wav.render_count()

			board.warm_theme()
			ended(preparer.link)
			await board.until_ready()
			board.warm_theme()

			expect([book.can_prepare(), board.is_first_showing(), board.preparing()]).toStrictEqual([
				true,
				false,
				false,
			])
			expect([run_board_sound_wav.render_count() - renders, board.failure()]).toStrictEqual([
				0,
				{ from_ms: undefined },
			])
		},
	)
})
