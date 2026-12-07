import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { describe, expect, it } from 'vitest'
import { run_board_hit_mark } from './run-board-hit-mark'
import { run_board_row_key } from './run-board-row-key'
import { run_board_spin } from './run-board-spin'
import { run_board_spot } from './run-board-spot'
import { run_board_type_rows, type Typing } from './run-board-type-rows'
import { run_board_theme_events, type BoardEvent } from './theme/run-board-theme-events'

// joshuafolkken/kit#9191: the header's notice is keyed by its words, and on a clickable board the words
// hold a marked issue link. The frame knows the row by that marked key (`run-board-row-sections.ts` →
// `known_of`); a keyed line whose key lost its marks was never among the keys known, so the row typed
// from its first letter on every redraw and started a NOTICE each time. No other test redraws a marked
// key more than once: this one takes the row through the spin, the typing and the events, a second apart.

const ORIGIN_MS = 10_000
const REDRAWS = 6
const SIZE = { rows: 24, columns: 100 }
const LINK = run_board_hit_mark.marked('https://example.com/issues/1', '#1')
const WORDS = `12:41 stop ${LINK} stopped`
const KNOWN: ReadonlySet<string> = new Set([run_board_row_key.key_of('notice', WORDS)])
const NO_KEYS: ReadonlySet<string> = new Set()

// The moment on the run's timeline of `at_ms`, whole ticks from the origin.
function moment_of(at_ms: number): number {
	return run_board_theme_events.tick_of(at_ms, ORIGIN_MS)
}

// What the redraws leave: every moment a row started typing, and the events the rows started.
interface Redrawn {
	starts: Set<number>
	events: ReadonlyArray<BoardEvent>
}

// The header's NOTICE row on the redraw at `second`: its clock a minute on, its words keyed.
function notice_row(second: number): string {
	const clock = `19${run_board_spot.COLON}${String(second).padStart(2, '0')}`

	return `  v1.0  ${clock}   ${run_board_row_key.keyed('notice', WORDS, WORDS)}`
}

// The notice appearing on a board already drawn, then redrawn `REDRAWS` times.
function redrawn(): Redrawn {
	const result: Redrawn = { starts: new Set(), events: run_board_theme_events.NO_EVENTS }
	let typing: Typing = run_board_type_rows.next(
		run_board_type_rows.NO_TYPING,
		{ keyed: [], known: NO_KEYS },
		ORIGIN_MS,
		true,
	)

	for (let second = 1; second <= REDRAWS; second += 1) {
		const { keyed } = run_board_spin.spun([notice_row(second)], '|', { size: SIZE })
		const now_ms = ORIGIN_MS + second * MS_PER_SECOND

		typing = run_board_type_rows.next(typing, { keyed, known: KNOWN }, now_ms, true)
		for (const line of typing.lines) result.starts.add(line.start_ms)
		result.events = run_board_theme_events.observed(result.events, typing.lines, moment_of, {})
	}

	return result
}

describe('run_board_type_rows.next over redraws of a notice keyed by marked words', () => {
	it('types the row once, from the redraw it appears on', () => {
		expect([...redrawn().starts]).toStrictEqual([ORIGIN_MS + MS_PER_SECOND])
	})

	it('starts one NOTICE, its words free of the marks', () => {
		const texts = redrawn().events.map((event) => `${event.name} ${event.text}`)

		expect(texts).toStrictEqual(['notice 12:41 stop #1 stopped'])
	})
})
