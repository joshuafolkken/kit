import { setImmediate as turn } from 'node:timers/promises'
import {
	run_board_sound_prepare_book,
	type Link,
} from '#scripts/run/board/sound/run-board-sound-prepare-book'
import { run_board_sound_store } from '#scripts/run/board/sound/run-board-sound-store'
import { run_board_sound_wait } from '#scripts/run/board/sound/run-board-sound-wait'
import { run_board_sound_wav } from '#scripts/run/board/sound/run-board-sound-wav'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_theme_defs, type Theme } from './run-board-theme-defs'
import { run_board_theme_demo_held } from './run-board-theme-demo-held'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

// A demo key's effect takes the board's own path: a ROW whose sound the store lacks is asked of the
// preparer once, renders nothing on the board's thread and starts — picture and sound together — on the
// frame after the answer, its timeline from that frame; a part alike. With nothing to wait on — the
// sound stored, or no preparer — it starts as the key is pressed, as it always did.

const book = run_board_sound_prepare_book
const { IDLE, enter_demo, run_of, tick_at } = run_board_theme_run
const THEME: Theme = 'wopr'
const { score } = run_board_theme_defs.THEME_DEFS[THEME]
const TICK_MS = 50
const ORIGIN_MS = 1000
const ROW_TEXT = 'demo row text'
const create_directory = temporary_directory()

// A run in demo mode whose ticks count from `ORIGIN_MS`, waiting as `waits` says.
function demo_run(waits: ThemeRun['waits']): ThemeRun {
	const run = run_of(THEME, () => undefined)

	tick_at(run, ORIGIN_MS)
	enter_demo(run)
	run.waits = waits

	return run
}

// The start ticks of the demo timeline's ROWs.
function row_starts(run: ThemeRun): Array<number> {
	return (run.demo?.timeline ?? IDLE).row.map(({ start }) => start)
}

// A preparer that records what reaches it.
function offered(): { link: Link; posted: Array<unknown> } {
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

// A run in demo mode whose waits are a live board's on `THEME`.
function board_run(): ThemeRun {
	return demo_run(run_board_sound_wait.waits_of({ theme: () => THEME }))
}

// The preparer's answer, ready, to the ask it was posted first.
async function answered_first(link: Link, posted: ReadonlyArray<unknown>): Promise<void> {
	const [ask] = posted as Array<{ id: string } | undefined>

	book.heard(link, { id: ask?.id, event: 'start' })
	book.heard(link, { id: ask?.id, event: 'done' })
	await turn()
}

// A wait that settles once `open` is called.
function gated(): { waiting: Promise<void>; open: () => void } {
	const gate = { open: (): void => undefined }
	const waiting = new Promise<void>((resolve) => {
		gate.open = resolve
	})

	return { waiting, open: () => gate.open() }
}

function unanswered(): boolean {
	return false
}

function never_answered(): () => boolean {
	return unanswered
}

beforeEach(() => {
	vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(create_directory('josh-demo-held-'))
})

afterEach(() => {
	vi.restoreAllMocks()
	book.reset()
})

describe('run_board_theme_demo_held — a demo key’s ROW whose sound the preparer renders', () => {
	it('asks once, renders nothing here, and starts on the frame after the answer', async () => {
		const { link, posted } = offered()
		const run = board_run()
		const before = run_board_sound_wav.render_count()

		run_board_theme_demo_held.event(run, 'r', ROW_TEXT, ORIGIN_MS)
		run_board_theme_demo_held.release(run, ORIGIN_MS + 4 * TICK_MS)
		const waiting = row_starts(run)

		await answered_first(link, posted)
		run_board_theme_demo_held.release(run, ORIGIN_MS + 6 * TICK_MS)

		// Asked once, rendered nowhere here, held until the answer, then started on the frame after it.
		expect([
			posted.length,
			run_board_sound_wav.render_count() - before,
			waiting,
			row_starts(run),
		]).toStrictEqual([1, 0, [], [6]])
	})

	it('starts as the key is pressed where its sound is stored, asking nothing', () => {
		const { posted } = offered()
		const run = board_run()

		score.row(ROW_TEXT.length, ROW_TEXT)
		run_board_theme_demo_held.event(run, 'r', ROW_TEXT, ORIGIN_MS)

		expect([posted.length, row_starts(run).length]).toStrictEqual([0, 1])
	})

	it('starts as the key is pressed on a board with no preparer, as before', () => {
		const run = board_run()

		run_board_theme_demo_held.event(run, 'r', ROW_TEXT, ORIGIN_MS)

		expect([book.is_empty(), row_starts(run).length]).toStrictEqual([true, 1])
	})
})

describe('run_board_theme_demo_held — keys pressed while one waits', () => {
	it('lets the newest key’s effect replace the one waiting', () => {
		const run = demo_run({ wait_event: never_answered })

		run_board_theme_demo_held.event(run, 'r', ROW_TEXT, ORIGIN_MS)
		run_board_theme_demo_held.event(run, 'i', ROW_TEXT, ORIGIN_MS + TICK_MS)
		run_board_theme_demo_held.release(run, ORIGIN_MS + 2 * TICK_MS)

		expect([run.demo?.waiting, row_starts(run)]).toStrictEqual([undefined, []])
	})
})

describe('run_board_theme_demo_held — a demo key’s part', () => {
	it('starts once its sound’s wait settles, on the next frame, played once through', async () => {
		const { waiting, open } = gated()
		const run = demo_run({ wait_part: async () => await waiting })

		run_board_theme_demo_held.part(run, 'ending', ORIGIN_MS)
		run_board_theme_demo_held.release(run, ORIGIN_MS + TICK_MS)
		const before = run.part

		open()
		await turn()
		run_board_theme_demo_held.release(run, ORIGIN_MS + 2 * TICK_MS)

		expect([before, run.part]).toStrictEqual([
			undefined,
			{ name: 'ending', start_ms: ORIGIN_MS + 2 * TICK_MS, is_once: true },
		])
	})

	it('starts at once where nothing waits', () => {
		const run = demo_run({})

		run_board_theme_demo_held.part(run, 'opening', ORIGIN_MS)

		expect(run.part).toStrictEqual({ name: 'opening', start_ms: ORIGIN_MS, is_once: true })
	})
})
