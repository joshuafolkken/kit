import { setImmediate as turn } from 'node:timers/promises'
import { run_board_theme_defs, type Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import type { ShowingParts } from '#scripts/run/board/theme/run-board-theme-opening-ms'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run_board_sound_prepare_ask, type PartAsk } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book } from './run-board-sound-prepare-book'
import type { Readied } from './run-board-sound-showing'
import { run_board_sound_showing_fixture, type Preparer } from './run-board-sound-showing-fixture'
import { run_board_sound_wait } from './run-board-sound-wait'
import { run_board_sound_wav } from './run-board-sound-wav'

// The ending asked ahead: a sound-on board with a preparer asks for its theme's ending with its start —
// behind the theme and its opening, which alone the start waits for — and with every showing begun
// after, behind that showing's own ask. Nothing waits for it, so no mark and no failure is told of it;
// the exit's ending joins the outstanding ask (one entry, one production), or plays at once where it is
// ready. The sound off, or no preparer, asks nothing ahead.

const book = run_board_sound_prepare_book
const fixture = run_board_sound_showing_fixture
const { OPENING, offered, started, switch_ } = fixture
const THEMES = { first: 'rk800', next: 'wopr' } as const
const ENDING_MS = 700
const ENDING: PartAsk = ['ending', ENDING_MS]

function parts(): ShowingParts {
	return { waited: [OPENING], ahead: [ENDING] }
}

function ids_of(preparer: Preparer): Array<string> {
	return preparer.posted.map((message) => String((message as { id?: unknown }).id))
}

function ending_id(theme: Theme): string {
	return run_board_sound_prepare_ask.part_ask(theme, ENDING).id
}

// The preparer's start and end of the part ask `id`.
function part_answered(preparer: Preparer, id: string, event: 'done' | 'fail' = 'done'): void {
	book.heard(preparer.link, { id, event: 'start' })
	book.heard(preparer.link, { id, event })
}

// The preparer's answers for `theme` and its opening, the ending left outstanding.
async function start_answered(preparer: Preparer, theme: Theme, board: Readied): Promise<void> {
	part_answered(preparer, run_board_sound_prepare_ask.part_ask(theme, OPENING).id)
	book.heard(preparer.link, { theme, event: 'start' })
	book.heard(preparer.link, { theme, event: 'done' })
	await board.until_ready()
}

beforeEach(() => {
	fixture.set_up()
})

afterEach(() => {
	fixture.tear_down()
})

describe('run_board_sound_showing — the ending asked ahead at the start', () => {
	it('asks it behind the theme and its opening, and the start’s wait ends without it', async () => {
		const preparer = offered()
		const board = started({ value: THEMES.first }, parts)
		const asked = ids_of(preparer)

		await start_answered(preparer, THEMES.first, board)
		board.warm_theme()

		expect(asked).toStrictEqual([
			THEMES.first,
			run_board_sound_prepare_ask.part_ask(THEMES.first, OPENING).id,
			ending_id(THEMES.first),
		])
		expect([board.is_waiting(), board.failure(), book.is_empty()]).toStrictEqual([
			false,
			undefined,
			false,
		])
	})

	it('tells nothing of its failure, which nothing waits for', async () => {
		const preparer = offered()
		const board = started({ value: THEMES.first }, parts)

		await start_answered(preparer, THEMES.first, board)
		part_answered(preparer, ending_id(THEMES.first), 'fail')
		await turn()
		board.warm_theme()

		expect([board.is_waiting(), board.failure()]).toStrictEqual([false, undefined])
	})
})

describe('run_board_sound_showing — the ending asked ahead on a switch', () => {
	it('asks the switched-to theme’s ending behind that theme’s own ask', async () => {
		const preparer = offered()
		const theme: { value: Theme } = { value: THEMES.first }
		const board = started(theme, parts)

		await start_answered(preparer, THEMES.first, board)
		part_answered(preparer, ending_id(THEMES.first))
		const before = preparer.posted.length

		theme.value = THEMES.next
		board.warm_theme()

		expect(ids_of(preparer).slice(before)).toStrictEqual([THEMES.next, ending_id(THEMES.next)])
	})
})

// The mark's probe (`run-board-spin.ts` → `would_prepare`) only looks: a showing it meets begun starts
// no preparer and is left for the frame's own warm to begin.
describe('run_board_sound_showing — a switch met first by the mark’s probe', () => {
	it('starts no preparer under the probe; the frame’s own warm begins the showing', () => {
		const preparer = offered()
		const theme: { value: Theme } = { value: THEMES.first }
		const board = fixture.shown(theme)

		theme.value = THEMES.next
		run_board_sound_wav.would_render(() => {
			board.warm_theme()
		})
		const is_idle = book.is_empty()

		board.warm_theme()

		expect([is_idle, ids_of(preparer)]).toStrictEqual([true, [THEMES.next]])
	})
})

describe('run_board_sound_showing — nothing asked ahead', () => {
	it('with the sound off', () => {
		const preparer = offered()

		switch_.is_on = false
		started({ value: THEMES.first }, parts).warm_theme()

		expect(preparer.posted).toStrictEqual([])
	})

	it('on a board offered no preparer', () => {
		started({ value: THEMES.first }, parts).warm_theme()

		expect(book.is_empty()).toBe(true)
	})
})

describe('run_board_sound_wait — the exit’s ending after the ask ahead', () => {
	const waits = run_board_sound_wait.waits_of({ theme: () => THEMES.first })

	it('joins the outstanding ask: no second production, ended by its answer', async () => {
		const preparer = offered()
		const board = started({ value: THEMES.first }, parts)

		await start_answered(preparer, THEMES.first, board)
		board.warm_theme()
		const before = preparer.posted.length
		const waiting = waits.wait_part?.('ending', ENDING_MS)
		const posted = preparer.posted.length - before

		part_answered(preparer, ending_id(THEMES.first))

		await expect(waiting).resolves.toBe('ready')
		expect(posted).toBe(0)
	})

	it('asks nothing and waits for no answer where the ending is ready', async () => {
		const preparer = offered()

		run_board_sound_wav.withhold(() => false)
		run_board_theme_defs.THEME_DEFS[THEMES.first].score.part('ending', ENDING_MS)

		await expect(waits.wait_part?.('ending', ENDING_MS)).resolves.toBeUndefined()
		expect(preparer.posted).toStrictEqual([])
	})
})
