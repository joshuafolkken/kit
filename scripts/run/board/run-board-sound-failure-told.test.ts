import { setImmediate as turn } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Layer } from './run-board-layer'
import { run_board_live_sound } from './run-board-live-sound'
import { run_board_preparing } from './run-board-preparing'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book, type Timer } from './run-board-sound-prepare-book'
import { run_board_sound_showing_fixture, type Preparer } from './run-board-sound-showing-fixture'
import type { TypingSound } from './run-board-sound-typing'
import { run_board_sound_wait } from './run-board-sound-wait'
import type { Theme } from './run-board-theme-defs'

// Every failed sound is told (joshuafolkken/kit#9419): a ROW's, a PROGRESS's, a part's (the opening
// and the ending) and a demo key's ask the preparer answers failed — the production failing, the
// preparer gone, silent past `SILENCE_MS`, or none that could start — starts its effect silent and
// tells the board's one failure (`run-board-sound-showing.ts` → `noted`), the mark a theme's failed
// showing shows for `FAILURE_SHOWN_MS`; a failure while it shows moves its end on. The live trill is
// the one the served page plays too (`run-board-web-ports.ts` → `typing_sound_of`).

const book = run_board_sound_prepare_book
const fixture = run_board_sound_showing_fixture
const { OPENING, answer, offered, opening_tone, started } = fixture
const { FAILURE_SHOWN_MS } = run_board_preparing
const THEME: Theme = 'rk800'
const SIZE = { rows: 24, columns: 80 }
// A whole turn of the event loop, many times over: time for any answer to land.
const TURNS = 20
const LETTERS = 31
const PART_MS = 1357
const LATER_MS = 3000
const SILENT: TypingSound = { set: () => undefined, stop: () => undefined }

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

async function turned(left = TURNS): Promise<void> {
	if (left === 0) return
	await turn()
	await turned(left - 1)
}

// The preparer's start and end of the ask `id`, `event` its end.
function heard(preparer: Preparer, id: string, event: 'done' | 'fail'): void {
	book.heard(preparer.link, { id, event: 'start' })
	book.heard(preparer.link, { id, event })
}

function last_id(preparer: Preparer): string {
	return (preparer.posted.at(-1) as { id: string }).id
}

interface Board {
	trill: TypingSound
	preparer: Preparer
	fire: () => void
}

// The live board's own trill under `THEME`, silent where it has none.
function live_trill(): TypingSound {
	const trill = run_board_live_sound.trill_of(
		{ typing_sound: SILENT, player: undefined, size: () => SIZE },
		fixture.KEYS,
		() => THEME,
	)

	return trill ?? SILENT
}

// Every ask but the theme's made ready, then the theme's.
function all_ready(preparer: Preparer): void {
	for (const { id } of preparer.posted as Array<{ id: string }>) {
		if (id !== THEME) heard(preparer, id, 'done')
	}

	answer(preparer, THEME, 'done')
}

// The live board's trill under `THEME`, its theme and every part the start asked made ready.
async function ready_board(): Promise<Board> {
	const { timer, fire } = timer_of()
	const preparer = offered(timer)
	const trill = live_trill()

	all_ready(preparer)
	await turned()
	trill.warm_theme?.()

	return { trill, preparer, fire }
}

// A ROW asked of `board` (its letters `letter`), answered `event`.
async function row_answered(
	board: Board,
	letter: string,
	event: 'done' | 'fail',
): Promise<(() => boolean) | undefined> {
	const check = board.trill.wait_event?.('row', LETTERS, letter.repeat(LETTERS))

	heard(board.preparer, last_id(board.preparer), event)
	await turned()

	return check
}

// The mark layer over `board`, telling of its failure.
function mark_layer(board: Board): Layer {
	return run_board_preparing.layer(run_board_preparing.mark_of(), () => false, board.trill.failure)
}

// The failure of `board` first drawn at `at_ms`.
function drawn_at(board: Board, at_ms: number): void {
	const failure = board.trill.failure?.()

	if (failure !== undefined) failure.from_ms = at_ms
}

type Asking = (trill: TypingSound) => unknown

const KINDS: ReadonlyArray<[string, Asking]> = [
	['ROW', (trill) => trill.wait_event?.('row', LETTERS, 'f'.repeat(LETTERS))],
	['PROGRESS', (trill) => trill.wait_event?.('progress', LETTERS, 'g'.repeat(LETTERS))],
	['opening', (trill) => trill.wait_part?.('opening', PART_MS)],
	['ending', (trill) => trill.wait_part?.('ending', PART_MS)],
]

const CAUSES: ReadonlyArray<[string, (board: Board) => void]> = [
	['its production failed', ({ preparer }) => heard(preparer, last_id(preparer), 'fail')],
	['the preparer is gone', ({ preparer }) => book.gone(preparer.link)],
	['the preparer is silent', ({ fire }) => fire()],
]

const CASES = KINDS.flatMap(([kind, asking]) =>
	CAUSES.map(([cause, failing]) => [kind, cause, asking, failing] as const),
)

beforeEach(() => {
	fixture.set_up()
})

afterEach(() => {
	fixture.tear_down()
})

describe('run_board_live_sound.trill_of — a failed sound told by the failure mark', () => {
	it.each(CASES)(
		'tells of a %s whose ask failed where %s',
		async (_kind, _cause, asking, failing) => {
			const board = await ready_board()
			const before = board.trill.failure?.()

			void asking(board.trill)
			failing(board)
			await turned()

			expect([before, board.trill.failure?.()]).toStrictEqual([undefined, { from_ms: undefined }])
		},
	)

	it('starts the event silent, and shows the mark for `FAILURE_SHOWN_MS` from its first frame', async () => {
		const board = await ready_board()
		const check = await row_answered(board, 'h', 'fail')

		drawn_at(board, 0)

		expect([check?.(), mark_layer(board).next_change_ms(0)]).toStrictEqual([true, FAILURE_SHOWN_MS])
	})

	it('tells of none where the preparer makes the sound ready', async () => {
		const board = await ready_board()
		const check = await row_answered(board, 'k', 'done')

		expect([check?.(), board.trill.failure?.()]).toStrictEqual([true, undefined])
	})
})

describe('run_board_live_sound.trill_of — another sound failing while the mark shows', () => {
	it('moves the end of the mark on, never clearing it', async () => {
		const board = await ready_board()
		const shown = mark_layer(board)

		await row_answered(board, 'i', 'fail')
		drawn_at(board, 0)
		const first = shown.next_change_ms(0)

		await row_answered(board, 'j', 'fail')
		const kept = board.trill.failure?.() !== undefined

		drawn_at(board, LATER_MS)

		expect([first, kept, shown.next_change_ms(LATER_MS)]).toStrictEqual([
			FAILURE_SHOWN_MS,
			true,
			LATER_MS + FAILURE_SHOWN_MS,
		])
	})
})

describe('run_board_sound_showing — a demo key’s part whose ask failed', () => {
	it('is told by the showing’s failure mark', async () => {
		const preparer = offered()
		const board = started({ value: THEME })

		heard(preparer, run_board_sound_prepare_ask.part_ask(THEME, OPENING).id, 'done')
		answer(preparer, THEME, 'done')
		await turned()
		board.warm_theme()
		board.part('ending', PART_MS, opening_tone)
		heard(preparer, last_id(preparer), 'fail')
		await turned()

		expect(board.failure()).toStrictEqual({ from_ms: undefined })
	})
})

describe('run_board_sound_wait — no preparer that could start', () => {
	it('tells the board of an event’s and a part’s failed ask', async () => {
		const failed = vi.fn()
		const waits = run_board_sound_wait.waits_of({ theme: () => THEME, failed })
		const asks = run_board_sound_wait.part_asks_of([], failed)

		const check = waits.wait_event?.('row', LETTERS, 'm'.repeat(LETTERS))

		await waits.wait_part?.('ending', PART_MS)
		run_board_sound_wait.held_part(asks, THEME, ['opening', PART_MS], opening_tone)
		await turned()

		expect([check?.(), failed.mock.calls.length]).toStrictEqual([true, 3])
	})
})
