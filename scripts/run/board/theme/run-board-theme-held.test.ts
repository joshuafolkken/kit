import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import type { TypingLine } from '#scripts/run/board/run-board-type-rows'
import { describe, expect, it } from 'vitest'
import { run_board_theme_events, type BoardEvent } from './run-board-theme-events'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

const { CSI } = run_board_control_characters

// An event whose sound a preparer still renders waits for its answer, however long, then starts with
// its timeline shifted to the tick it is released on; held events go out in arrival order, an event
// behind a held one waits behind it, and a board where nothing waits is today's (joshuafolkken/kit#9399
// Q1, Q2). The ending at exit waits for its sound no longer than `EXIT_WAIT_MS`.

const { EXIT_WAIT_MS } = run_board_theme_run
// The owner's cap on the ending's wait at exit.
const EXIT_CAP_MS = 1000
const TICK_MS = 50
// Far past the cap an effect once waited at most (joshuafolkken/kit#9399).
const LONG_WAIT_MS = 10_000
const ORIGIN_MS = 1000
const YELLOW = `${CSI}33m`
const RESET = `${CSI}0m`

function line(key: string, start_ms: number, text: string): TypingLine {
	return { key, index: 0, row: 1, text: `  ${text}`, prefix_columns: 2, start_ms }
}

// A run whose origin is set, and the waits a board with a preparer gives it: `waiting` texts wait until
// `answers` says they are answered; every wait asked recorded.
function run_with(waiting: ReadonlySet<string>): {
	run: ThemeRun
	answers: Set<string>
	asked: Array<string>
} {
	const run = run_board_theme_run.run_of('', () => undefined)
	const answers = new Set<string>()
	const asked: Array<string> = []

	run_board_theme_run.tick_at(run, ORIGIN_MS)
	run.waits = {
		wait_event: (_kind, _letters, text) => {
			asked.push(text)

			return waiting.has(text) ? () => answers.has(text) : undefined
		},
	}

	return { run, answers, asked }
}

function starts(run: ThemeRun): Array<[string, number]> {
	return run.events.map((event: BoardEvent) => [event.text, event.start])
}

describe('run_board_theme_held — an event waiting for its sound', () => {
	it('starts on the answer, its start the tick released on, its effect’s length the same', () => {
		const { run, answers } = run_with(new Set(['row b']))
		const at = ORIGIN_MS + 2 * TICK_MS

		run_board_theme_held.observe(run, [line('lanes:1', at, 'row b')], at)
		expect(run.events).toHaveLength(0)
		answers.add('row b')
		run_board_theme_held.release(run, at + 3 * TICK_MS)

		expect(starts(run)).toStrictEqual([['row b', 5]])
		const [event] = run.events

		expect(event === undefined ? 0 : run_board_theme_events.end_of(event, {}) - event.start).toBe(5)
	})

	it('stays held however long the answer takes, with no cap, and starts on it', () => {
		const { run, answers } = run_with(new Set(['row b']))

		run_board_theme_held.observe(run, [line('lanes:1', ORIGIN_MS, 'row b')], ORIGIN_MS)
		run_board_theme_held.release(run, ORIGIN_MS + LONG_WAIT_MS)
		expect(run.events).toHaveLength(0)
		answers.add('row b')
		run_board_theme_held.release(run, ORIGIN_MS + LONG_WAIT_MS + TICK_MS)

		expect(starts(run)).toStrictEqual([['row b', LONG_WAIT_MS / TICK_MS + 1]])
	})

	it('keeps arrival order: one needing no wait waits behind a held one, then both go in order', () => {
		const { run, answers } = run_with(new Set(['row a']))
		const lines = [line('lanes:1', ORIGIN_MS, 'row a'), line('now:x', ORIGIN_MS + TICK_MS, 'next')]

		run_board_theme_held.observe(run, lines, ORIGIN_MS + TICK_MS)
		expect(run.events).toHaveLength(0)
		answers.add('row a')
		run_board_theme_held.release(run, ORIGIN_MS + 2 * TICK_MS)

		expect(starts(run)).toStrictEqual([
			['row a', 2],
			['next', 2],
		])
	})
})

describe('run_board_theme_held — the words an event’s sound is asked by', () => {
	it('are its plain words, as the sound played reads them, its styling left out', () => {
		const { run, asked } = run_with(new Set())

		run_board_theme_held.observe(
			run,
			[line('lanes:1', ORIGIN_MS, `${YELLOW}row b${RESET}`)],
			ORIGIN_MS,
		)

		expect(asked).toStrictEqual(['row b'])
	})
})

describe('run_board_theme_held — one ask per event', () => {
	it('asks once per event, never again for one held or on the timeline', () => {
		const { run, answers, asked } = run_with(new Set(['row a']))
		const lines = [line('lanes:1', ORIGIN_MS, 'row a')]

		run_board_theme_held.observe(run, lines, ORIGIN_MS)
		run_board_theme_held.observe(run, lines, ORIGIN_MS + TICK_MS)
		answers.add('row a')
		run_board_theme_held.release(run, ORIGIN_MS + 2 * TICK_MS)
		run_board_theme_held.observe(run, lines, ORIGIN_MS + 2 * TICK_MS)

		expect([asked, run.events.length]).toStrictEqual([['row a'], 1])
	})
})

// A leaving board's clock: `now` fixed, each sleep recorded and settled once `wake` is called.
function clock_of(): {
	clock: { now: () => number; sleep: (ms: number) => Promise<void> }
	slept: Array<number>
	wake: () => void
} {
	const slept: Array<number> = []
	const wakes: Array<() => void> = []

	return {
		clock: {
			now: () => ORIGIN_MS,
			sleep: async (ms) => {
				slept.push(ms)
				await new Promise<void>((resolve) => {
					wakes.push(resolve)
				})
			},
		},
		slept,
		wake: () => {
			for (const resolve of wakes) resolve()
		},
	}
}

describe('run_board_theme_run.play_leaving — the ending at exit', () => {
	it('starts once its sound’s wait settles', async () => {
		const { run } = run_with(new Set())
		const gate: { open: () => void } = { open: () => undefined }
		const waiting = new Promise<void>((resolve) => {
			gate.open = resolve
		})

		run.waits = { wait_part: async () => await waiting }
		const played = run_board_theme_run.play_leaving(run, 900, clock_of().clock)

		expect(run.part).toBeUndefined()
		gate.open()
		await played

		expect(run.part?.name).toBe('ending')
	})

	it('starts without its sound once a second passes unanswered, under the mark meanwhile', async () => {
		const { run } = run_with(new Set())
		const { clock, slept, wake } = clock_of()

		run.waits = { wait_part: async () => await new Promise<void>(() => undefined) }
		const played = run_board_theme_run.play_leaving(run, 900, clock)

		expect([run.part, slept, EXIT_WAIT_MS]).toStrictEqual([undefined, [EXIT_CAP_MS], EXIT_CAP_MS])
		expect(run_board_theme_held.is_holding(run)).toBe(true)
		wake()
		await played

		expect([run.part?.name, run_board_theme_held.is_holding(run)]).toStrictEqual(['ending', false])
	})

	it('starts at once, in the same turn, where nothing waits', () => {
		const { run } = run_with(new Set())

		const played = run_board_theme_run.play_leaving(run, 900, clock_of().clock)

		expect([played, run.part?.name]).toStrictEqual([undefined, 'ending'])
	})
})

describe('run_board_theme_held — nothing waits', () => {
	const lines = [
		line('lanes:1', ORIGIN_MS - 3 * TICK_MS, 'row a'),
		line('notice:n', ORIGIN_MS - TICK_MS, 'alert'),
		line('now:p', ORIGIN_MS - 2 * TICK_MS, 'progress'),
	]

	it('adds each event as it arrives with its own start, as a board with no wait observes them', () => {
		const run = run_board_theme_run.run_of('', () => undefined)

		run_board_theme_held.observe(run, lines, ORIGIN_MS)

		const expected = run_board_theme_events.observed(
			[],
			lines,
			(at_ms) => run_board_theme_run.moment_at(run, at_ms),
			{},
		)

		expect(run.events).toStrictEqual(expected)
	})

	it('asks nothing in demo mode, whose real events sound nothing', () => {
		const { run, asked } = run_with(new Set(['row a']))

		run_board_theme_run.enter_demo(run)
		run_board_theme_held.observe(run, lines, ORIGIN_MS)

		expect([asked, run.events.length]).toStrictEqual([[], 3])
	})
})
