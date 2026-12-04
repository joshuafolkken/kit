import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_store } from './run-board-sound-store'
import { run_board_sound_wait } from './run-board-sound-wait'
import { run_board_sound_wav } from './run-board-sound-wav'
import { run_board_theme_defs, type Theme } from './run-board-theme-defs'

// Where a preparer renders for the board, its thread renders no ROW, PROGRESS or part sound: a missing
// one is asked once, an arriving event waits for the answer, a part waits at most the cap, and a demo
// key's sound renders here as before (joshuafolkken/kit#9399 Q1–Q3).

const book = run_board_sound_prepare_book
const THEME: Theme = 'wopr'
const ROW_ID = 'wopr:row:31'
const OPENING_MS = 1357
const { score } = run_board_theme_defs.THEME_DEFS[THEME]
const create_directory = temporary_directory()

interface Offered {
	link: Link
	posted: Array<unknown>
}

function offered(): Offered {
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

type Waits = ReturnType<typeof run_board_sound_wait.waits_of>

function board(sleep?: (ms: number) => Promise<void>): Waits {
	return run_board_sound_wait.waits_of({ theme: () => THEME, sleep })
}

function renders_of(resolve: () => unknown): number {
	const before = run_board_sound_wav.render_count()

	resolve()

	return run_board_sound_wav.render_count() - before
}

function opening(): unknown {
	return score.part('opening', OPENING_MS)
}

beforeEach(() => {
	vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(create_directory('josh-wait-'))
})

afterEach(() => {
	vi.restoreAllMocks()
	book.reset()
})

describe('run_board_sound_wait — an arriving event', () => {
	it('waits on one ask per sound however many events need it, and is answered by it', async () => {
		const { link, posted } = offered()
		const checks = [1, 2, 3].map(() => board().wait_event?.('row', 31, 'p'.repeat(31)))

		expect(posted).toHaveLength(1)
		expect(checks.map((check) => check?.())).toStrictEqual([false, false, false])
		book.heard(link, { id: ROW_ID, event: 'start' })
		book.heard(link, { id: ROW_ID, event: 'done' })
		await vi.waitFor(() => {
			expect(checks.map((check) => check?.())).toStrictEqual([true, true, true])
		})
	})

	it('does not wait where no preparer renders, or the sound is stored', () => {
		expect(board().wait_event?.('row', 32, 'r'.repeat(32))).toBeUndefined()
		offered()
		score.row(33, 'r'.repeat(33))

		expect(board().wait_event?.('row', 33, 'r'.repeat(33))).toBeUndefined()
	})
})

// The preparer's start and failure of the ask `id`.
function failed(link: Link, id: string): void {
	book.heard(link, { id, event: 'start' })
	book.heard(link, { id, event: 'fail' })
}

describe('run_board_sound_wait — an event whose sound’s ask failed', () => {
	it('is asked again by a later event of its letters, once, and never by a check', async () => {
		const { link, posted } = offered()
		const text = 'q'.repeat(31)
		const check = board().wait_event?.('row', 31, text)

		failed(link, ROW_ID)
		await vi.waitFor(() => {
			expect(check?.()).toBe(true)
		})
		check?.()
		expect(posted).toHaveLength(1)
		board().wait_event?.('row', 31, text)

		expect(posted).toStrictEqual([posted[0], posted[0]])
	})
})

describe('run_board_sound_wait.event_sound — no render on the board’s thread', () => {
	it('renders a board event’s missing sound nowhere here where a preparer renders', () => {
		offered()

		expect(
			renders_of(() => run_board_sound_wait.event_sound('row', false, () => score.row(34))),
		).toBe(0)
	})

	it('renders a demo key’s, and every one without a preparer, as before', () => {
		expect(
			renders_of(() => run_board_sound_wait.event_sound('row', false, () => score.row(35))),
		).toBe(1)
		offered()

		expect(
			renders_of(() => run_board_sound_wait.event_sound('row', true, () => score.row(36))),
		).toBe(1)
	})
})

describe('run_board_sound_wait — a part', () => {
	it('starts at the cap where the preparer has not answered', async () => {
		const { posted } = offered()
		const slept: Array<number> = []

		async function sleep(ms: number): Promise<void> {
			slept.push(ms)
		}

		await board(sleep).wait_part?.('ending', 1234)

		expect(slept).toStrictEqual([run_board_sound_prepare_ask.WAIT_CAP_MS])
		expect(posted).toStrictEqual([run_board_sound_prepare_ask.part_ask(THEME, ['ending', 1234])])
	})

	it('asks a part the board holds back once per theme, part and length, rendering none', () => {
		const { posted } = offered()
		const asked = run_board_sound_wait.part_asks_of()
		const renders = renders_of(() => {
			for (let count = 0; count < 3; count += 1) {
				run_board_sound_wait.held_part(asked, THEME, ['opening', OPENING_MS], opening)
			}
		})

		expect([renders, posted.length]).toStrictEqual([0, 1])
	})
})
