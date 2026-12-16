import type { KeyReading } from '#scripts/run/board/run-board-keys'
import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import type { ShowingParts } from '#scripts/run/board/theme/run-board-theme-opening-ms'
import { temporary_directory } from '#tools/test/temporary-directory'
import { vi } from 'vitest'
import { run_board_sound_desk } from './run-board-sound-desk'
import { run_board_sound_player } from './run-board-sound-player'
import { run_board_sound_prepare } from './run-board-sound-prepare'
import {
	run_board_sound_prepare_book,
	type Link,
	type PartAsk,
	type Timer,
} from './run-board-sound-prepare-book'
import { run_board_sound_showing, type Readied } from './run-board-sound-showing'
import { run_board_sound_store } from './run-board-sound-store'
import type { Note } from './run-board-sound-synth'
import { run_board_sound_wav } from './run-board-sound-wav'

// A board's showings where a preparer renders for it, in a scratch store: a theme's first-showing
// sounds stood in for by one short tone named by its theme, its opening by one of its own, and a
// preparer that records its asks and is answered by the test.

const book = run_board_sound_prepare_book
const TONE: ReadonlyArray<Note> = [{ pitch: 'A4', ms: 5, wave: 'sine' }]
const OPENING_TONE: ReadonlyArray<Note> = [{ pitch: 'C5', ms: 7, wave: 'sine' }]
const OPENING_MS = 500
const OPENING: PartAsk = ['opening', OPENING_MS]
const create_directory = temporary_directory()

// The sound switch the board's keys read.
const switch_ = { is_on: true }
const KEYS: KeyReading = { folded: undefined, sound: () => switch_.is_on }

// The first-showing sound a theme's showing resolves.
function tone_of(theme: Theme): string | undefined {
	return run_board_sound_wav.cached_wav(`fixture-${theme}`, TONE)
}

// The theme's opening of `OPENING_MS`.
function opening_tone(): string | undefined {
	return run_board_sound_wav.cached_wav('fixture-opening', OPENING_TONE)
}

// `render` run as the preparer's thread would, outside the board's hold, which holds again after it:
// a live board's thread never synthesizes (`run-board-sound-showing.ts` → `readied`).
function as_preparer(render: () => unknown): void {
	run_board_sound_wav.withhold(() => false)
	render()
	run_board_sound_wav.withhold(() => true)
}

// The preparer's thread made to have rendered `theme`'s first showing.
function theme_rendered_ahead(theme: Theme): void {
	as_preparer(() => tone_of(theme))
}

// The preparer's thread made to have rendered `theme` and its opening.
function rendered_ahead(theme: Theme): void {
	as_preparer(() => [tone_of(theme), opening_tone()])
}

// A preparer that records what reaches it, and how often it was closed.
interface Preparer {
	link: Link
	posted: Array<unknown>
	closes: number
}

function offered(timer?: Timer): Preparer {
	const preparer: Preparer = {
		posted: [],
		closes: 0,
		link: {
			post: (message) => {
				preparer.posted.push(message)
			},
			close: () => {
				preparer.closes += 1
			},
		},
	}

	book.offer(() => preparer.link, timer)

	return preparer
}

// A silence timer whose deadlines fire only when `fire` is called.
function timer_of(): { timer: Timer; fire: () => void } {
	const due: Array<() => void> = []

	return {
		timer: (fire) => {
			due.push(fire)

			return () => {
				due.splice(due.indexOf(fire), 1)
			}
		},
		fire: () => {
			for (const each of due.splice(0)) each()
		},
	}
}

// The preparer's messages for the production of `theme` — its start, then its end — and each part
// asked with it done, each by its own ask's id.
function answer(preparer: Preparer, theme: Theme, event: 'done' | 'fail'): void {
	const ids = preparer.posted.map((message) => String((message as { id?: unknown }).id))
	const parts = ids.filter((id) => id.startsWith(`${theme}:`))

	for (const id of parts) {
		book.heard(preparer.link, { id, event: 'start' })
		book.heard(preparer.link, { id, event: 'done' })
	}

	book.heard(preparer.link, { theme, event: 'start' })
	book.heard(preparer.link, { theme, event })
}

// The showings of a board that shows `theme.value`, not started.
function shown(theme: { value: Theme }): Readied {
	return run_board_sound_showing.readied(
		() => theme.value,
		{ theme: theme.value, warmed: undefined },
		{ keys: KEYS },
	)
}

// The showings of a board that shows `theme.value`, its showings asking for `parts` — the start waiting
// for the opening, nothing asked ahead.
function started(
	theme: { value: Theme },
	parts: (theme: Theme) => ShowingParts = () => ({ waited: [OPENING], ahead: [] }),
): Readied {
	const readied = shown(theme)

	readied.start(parts)

	return readied
}

// A scratch store, stand-in first showings and no player; the sound switch on.
function set_up(): void {
	vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(create_directory('josh-showing-'))
	vi.spyOn(run_board_sound_prepare, 'first_showing').mockImplementation((theme) => [tone_of(theme)])
	vi.spyOn(run_board_sound_player, 'prepare').mockReturnValue(undefined)
	switch_.is_on = true
}

// The host desk's trills are emptied too: a board started here with no player of its own heard its
// trill on the desk every later test file in a shared worker draws from, and a key skipping an
// opening there would then sound through the real player.
function tear_down(): void {
	book.reset()
	run_board_sound_desk.desk_of().trills.clear()
	run_board_sound_wav.withhold(() => false)
	vi.restoreAllMocks()
}

const run_board_sound_showing_fixture = {
	KEYS,
	OPENING,
	OPENING_MS,
	answer,
	offered,
	opening_tone,
	rendered_ahead,
	set_up,
	shown,
	started,
	switch_,
	tear_down,
	theme_rendered_ahead,
	timer_of,
}

export { run_board_sound_showing_fixture, type Preparer }
