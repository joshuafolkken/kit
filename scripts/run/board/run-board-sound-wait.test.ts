import { rmSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book, type Link, type Timer } from './run-board-sound-prepare-book'
import { run_board_sound_store } from './run-board-sound-store'
import { run_board_sound_wait } from './run-board-sound-wait'
import { run_board_sound_wav } from './run-board-sound-wav'
import { run_board_theme_defs, type Theme } from './run-board-theme-defs'

// Where a preparer renders for the board, its thread renders no ROW, PROGRESS or part sound — a demo
// key's alike: a missing one is asked once, and an arriving event or a part waits for the answer with no
// cap, ending only on ready or on the preparation's failure — failed, silent past `SILENCE_MS`, or
// gone (joshuafolkken/kit#9399 Q1–Q3).

const book = run_board_sound_prepare_book
const THEME: Theme = 'wopr'
const ROW_ID = 'wopr:row:31'
const ENDING_MS = 1234
const OPENING_MS = 1357
// Past the store's check interval (a day), so the store is asked whether it still keeps a sound.
const DAY_AND_MORE_MS = 2 * 24 * 60 * 60 * 1000
const { score } = run_board_theme_defs.THEME_DEFS[THEME]
const create_directory = temporary_directory()

interface Offered {
	link: Link
	posted: Array<unknown>
}

// A preparer offered, its silence measured by `timer` where one is given.
function offered(timer?: Timer): Offered {
	const posted: Array<unknown> = []
	const link: Link = {
		post: (message) => {
			posted.push(message)
		},
		close: () => undefined,
	}

	book.offer(() => link, timer)

	return { link, posted }
}

type Waits = ReturnType<typeof run_board_sound_wait.waits_of>

function board(): Waits {
	return run_board_sound_wait.waits_of({ theme: () => THEME })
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

	it('does not wait where the sound is stored', () => {
		offered()
		score.row(33, 'r'.repeat(33))

		expect(board().wait_event?.('row', 33, 'r'.repeat(33))).toBeUndefined()
	})

	it('ends its wait at once, silent, where no preparer is offered', async () => {
		const check = board().wait_event?.('row', 32, 'r'.repeat(32))

		await vi.waitFor(() => {
			expect([check?.(), book.is_empty()]).toStrictEqual([true, true])
		})
	})
})

describe('run_board_sound_wait — an event whose stored sound was pruned since', () => {
	it('asks the preparer for it again on its next use, so it plays again', () => {
		const scope = create_directory('josh-wait-pruned-')
		const text = 'u'.repeat(36)

		vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(scope)
		const { posted } = offered()

		score.row(36, text)
		rmSync(scope, { recursive: true })
		vi.spyOn(Date, 'now').mockReturnValue(Date.now() + DAY_AND_MORE_MS)

		expect([board().wait_event?.('row', 36, text), posted]).toStrictEqual([
			expect.any(Function),
			[expect.objectContaining({ id: 'wopr:row:36' })],
		])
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

// A silence timer whose deadline fires only when `fire` is called.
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

// A turn of the event loop, for answers that would settle within it.
async function turned(): Promise<void> {
	await setImmediate()
}

// `state` settled once `waiting` does.
async function settled(
	waiting: Promise<unknown> | undefined,
	state: { is_settled: boolean },
): Promise<void> {
	await waiting
	state.is_settled = true
}

// With no preparer the ask still goes out and fails as it is made: the event is held until that answer
// lands, a turn later — on a board, its next frame (`run-board-theme-held.ts`).
describe('run_board_sound_wait — an event on a board with no preparer', () => {
	it('is held until its failed answer lands, a turn later, not released as it arrives', async () => {
		const check = board().wait_event?.('row', 37, 'n'.repeat(37))
		const at_once = check?.()

		await turned()

		expect([at_once, check?.()]).toStrictEqual([false, true])
	})
})

describe('run_board_sound_wait — an event whose preparation failed otherwise', () => {
	it('ends its wait as the preparer is taken for hung, silent past `SILENCE_MS`', async () => {
		const { timer, fire } = timer_of()

		offered(timer)
		const check = board().wait_event?.('row', 31, 'h'.repeat(31))

		await turned()
		expect(check?.()).toBe(false)
		fire()

		await vi.waitFor(() => {
			expect(check?.()).toBe(true)
		})
	})

	it('ends its wait as the preparer runs other code, which stays offered', async () => {
		const { link } = offered()
		const check = board().wait_event?.('row', 31, 'd'.repeat(31))

		book.heard(link, { mismatch: true })

		await vi.waitFor(() => {
			expect([check?.(), book.can_prepare()]).toStrictEqual([true, true])
		})
	})
})

describe('run_board_sound_wait.event_sound — no render on the board’s thread', () => {
	it('renders a missing sound nowhere here where a preparer renders — a demo key’s alike', () => {
		offered()

		expect(renders_of(() => run_board_sound_wait.event_sound(() => score.row(34)))).toBe(0)
	})

	it('renders a missing NOTICE nowhere here either: it is made ready with its theme', () => {
		offered()

		expect(renders_of(() => run_board_sound_wait.event_sound(() => score.notice()))).toBe(0)
	})

	it('renders none without a preparer either: the board’s thread never synthesizes', () => {
		expect(renders_of(() => run_board_sound_wait.event_sound(() => score.row(35)))).toBe(0)
	})
})

describe('run_board_sound_wait — a part', () => {
	it('waits for the preparer’s answer with no cap, then settles', async () => {
		const { link, posted } = offered()
		const { id } = run_board_sound_prepare_ask.part_ask(THEME, ['ending', ENDING_MS])
		const state = { is_settled: false }

		void settled(board().wait_part?.('ending', ENDING_MS), state)
		await turned()
		expect([state.is_settled, posted]).toStrictEqual([
			false,
			[run_board_sound_prepare_ask.part_ask(THEME, ['ending', ENDING_MS])],
		])
		book.heard(link, { id, event: 'start' })
		book.heard(link, { id, event: 'done' })

		await vi.waitFor(() => {
			expect(state.is_settled).toBe(true)
		})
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
