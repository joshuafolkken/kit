import { run_board_preparing, type Failure } from '#scripts/run/board/run-board-preparing'
import { describe, expect, it } from 'vitest'
import { run_board_theme_demo_held } from './run-board-theme-demo-held'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_held_fixture } from './run-board-theme-held-fixture'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

// Whenever an effect waits for the sound a preparer makes, the preparing mark is on the board's frames:
// from the frame it is held on until the frame it starts on, however short the wait — a ROW, a PROGRESS,
// a demo key's event or part, the ending at exit. With nothing waiting — every sound stored, no
// preparer — no mark shows.

const { ARRIVAL_TICK, PROGRESS_KEY, ROW_KEY, ROW_TEXT, TICK_MS } = run_board_theme_held_fixture
const { all, at_tick, demo_of, frame, is_marked, marks, typing_line, waiting_run } =
	run_board_theme_held_fixture
const { FAILED, FAILURE_SHOWN_MS, WORDS } = run_board_preparing
const RELEASE_TICK = 6
const HELD_FRAMES = RELEASE_TICK - ARRIVAL_TICK
const FRAMES = 8
// The last tick, from the first that tells of a failure, that still does.
const SHOWN_TICKS = FAILURE_SHOWN_MS / TICK_MS

async function settled(): Promise<void> {
	await new Promise<void>((resolve) => {
		setImmediate(resolve)
	})
}

// Whether the frame at `tick` tells of `failure`.
function says(run: ThemeRun, tick: number, failure: Failure): boolean {
	return frame(run, tick, failure).some((line) => line.includes(FAILED))
}

function never(): Promise<void> {
	return new Promise<void>(() => undefined)
}

describe('the preparing mark over an event held for its sound', () => {
	it.each([
		['ROW', ROW_KEY],
		['PROGRESS', PROGRESS_KEY],
	])('shows over a %s from the frame it is held on until the frame it starts on', (_name, key) => {
		const { run, answer } = waiting_run()

		expect(is_marked(frame(run, 0))).toBe(false)
		run_board_theme_held.observe(run, [typing_line(key, ARRIVAL_TICK)], at_tick(ARRIVAL_TICK))
		expect(marks(run, ARRIVAL_TICK, HELD_FRAMES)).toStrictEqual(all(true, HELD_FRAMES))
		answer()

		expect(marks(run, RELEASE_TICK, 2)).toStrictEqual([false, false])
		expect(run.events.map((event) => event.start)).toStrictEqual([RELEASE_TICK])
	})

	it('never shows where the sound is stored, or with no preparer', () => {
		for (const { run } of [waiting_run('stored'), waiting_run('unprepared')]) {
			run_board_theme_held.observe(run, [typing_line(ROW_KEY, 0)], at_tick(0))
			expect(marks(run, 0, FRAMES)).toStrictEqual(all(false, FRAMES))
		}
	})
})

describe('the preparing mark when the held event’s ask fails', () => {
	it('goes on the answer, the event started, and leaves no mark behind', () => {
		const { run, answer } = waiting_run()

		run_board_theme_held.observe(run, [typing_line(ROW_KEY, 0)], at_tick(0))
		expect(is_marked(frame(run, 0))).toBe(true)
		answer()

		expect(marks(run, 1, FRAMES)).toStrictEqual(all(false, FRAMES))
		expect([run.held, run.events.length]).toStrictEqual([[], 1])
	})

	it('keeps a showing’s failure words for after the mark, for their whole time', () => {
		const { run, answer } = waiting_run()
		const failure = { from_ms: undefined }

		run_board_theme_held.observe(run, [typing_line(ROW_KEY, 0)], at_tick(0))
		const held = frame(run, 0, failure)

		expect([held.some((line) => line.includes(WORDS)), failure.from_ms]).toStrictEqual([
			true,
			undefined,
		])
		answer()
		const told = [1, SHOWN_TICKS, SHOWN_TICKS + 1].map((tick) => says(run, tick, failure))

		expect([told, failure.from_ms]).toStrictEqual([[true, true, false], at_tick(1)])
	})
})

describe('the preparing mark over a demo key’s held effect', () => {
	it('shows over a demo ROW until the frame it starts on', () => {
		const { run, answer } = demo_of()

		run_board_theme_demo_held.event(run, 'r', ROW_TEXT, at_tick(ARRIVAL_TICK))
		expect(marks(run, ARRIVAL_TICK, HELD_FRAMES)).toStrictEqual(all(true, HELD_FRAMES))
		answer()

		expect(marks(run, RELEASE_TICK, 2)).toStrictEqual([false, false])
	})

	it.each(['opening', 'ending'] as const)('shows over a demo %s until it starts', async (name) => {
		const { run, answer } = demo_of()

		run_board_theme_demo_held.part(run, name, at_tick(ARRIVAL_TICK))
		expect(marks(run, ARRIVAL_TICK, HELD_FRAMES)).toStrictEqual(all(true, HELD_FRAMES))
		answer()
		await settled()

		expect(is_marked(frame(run, RELEASE_TICK))).toBe(false)
		expect(run.part?.name).toBe(name)
	})
})

describe('the preparing mark over the ending at exit', () => {
	it('shows while the ending waits for its sound, and is gone from the frame it starts on', async () => {
		const { run, answer } = waiting_run()
		const clock = { now: () => at_tick(RELEASE_TICK), sleep: never }
		const played = run_board_theme_run.play_leaving(run, TICK_MS, clock)

		expect(marks(run, ARRIVAL_TICK, HELD_FRAMES)).toStrictEqual(all(true, HELD_FRAMES))
		answer()
		await played

		expect([run.part?.name, is_marked(frame(run, RELEASE_TICK))]).toStrictEqual(['ending', false])
	})
})
