import { describe, expect, it } from 'vitest'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_theme_events, type BoardEvent } from './run-board-theme-events'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'
import type { TypingLine } from './run-board-type-rows'

// An event whose sound a preparer still renders waits for it, at most the cap from its arrival, then
// starts with its timeline shifted to the tick it is released on; held events go out in arrival order,
// an event behind a held one waits behind it, and a board where nothing waits is today's
// (joshuafolkken/kit#9399 Q1, Q2).

const { WAIT_CAP_MS } = run_board_sound_prepare_ask
const TICK_MS = 50
const ORIGIN_MS = 1000
const YELLOW = '\u{1B}[33m'
const RESET = '\u{1B}[0m'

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

	it('starts without waiting further once the cap passes unanswered', () => {
		const { run } = run_with(new Set(['row b']))

		run_board_theme_held.observe(run, [line('lanes:1', ORIGIN_MS, 'row b')], ORIGIN_MS)
		run_board_theme_held.release(run, ORIGIN_MS + WAIT_CAP_MS - 1)
		expect(run.events).toHaveLength(0)
		run_board_theme_held.release(run, ORIGIN_MS + WAIT_CAP_MS)

		expect(starts(run)).toStrictEqual([['row b', WAIT_CAP_MS / TICK_MS]])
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
		const { run, asked } = run_with(new Set(['row a']))
		const lines = [line('lanes:1', ORIGIN_MS, 'row a')]

		run_board_theme_held.observe(run, lines, ORIGIN_MS)
		run_board_theme_held.observe(run, lines, ORIGIN_MS + TICK_MS)
		run_board_theme_held.release(run, ORIGIN_MS + WAIT_CAP_MS)
		run_board_theme_held.observe(run, lines, ORIGIN_MS + WAIT_CAP_MS)

		expect([asked, run.events.length]).toStrictEqual([['row a'], 1])
	})
})

describe('run_board_theme_run.play_ready — the ending at exit', () => {
	it('starts once its sound’s wait settles', async () => {
		const { run } = run_with(new Set())
		const gate: { open: () => void } = { open: () => undefined }
		const waiting = new Promise<void>((resolve) => {
			gate.open = resolve
		})

		run.waits = { wait_part: async () => await waiting }
		const played = run_board_theme_run.play_ready(run, 'ending', 900, () => ORIGIN_MS)

		expect(run.part).toBeUndefined()
		gate.open()
		await played

		expect(run.part?.name).toBe('ending')
	})

	it('starts at once, in the same turn, where nothing waits', () => {
		const { run } = run_with(new Set())

		const played = run_board_theme_run.play_ready(run, 'ending', 900, () => ORIGIN_MS)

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

		expect(run.events).toStrictEqual(run_board_theme_events.observed([], lines, ORIGIN_MS, {}))
	})

	it('asks nothing in demo mode, whose real events sound nothing', () => {
		const { run, asked } = run_with(new Set(['row a']))

		run_board_theme_run.enter_demo(run)
		run_board_theme_held.observe(run, lines, ORIGIN_MS)

		expect([asked, run.events.length]).toStrictEqual([[], 3])
	})
})
