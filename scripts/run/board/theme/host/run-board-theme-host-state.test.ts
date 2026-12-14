import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { run_board_theme_host_fixture } from './run-board-theme-host-fixture'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Channel, ThemeState } from './run-board-theme-host-types'

// joshuafolkken/kit#8917: the theme host's event state against the confirmed theme demo's. The
// demo side is the state the demo host's own `state_of` gave for its events at a spread of ticks,
// recorded in `__snapshots__/run-board-theme-host-probe.json` (see the frame test for how).

const { HOST } = run_board_theme_host_fixture
const { active, channel, finished, held, state_of, ticks_of, total_of, typed_ticks } =
	run_board_theme_host_state
const { FAR, NOTICE_END, PEAK_TICKS, TRACE_END } = run_board_theme_host_state

const PROBE_URL = new URL('__snapshots__/run-board-theme-host-probe.json', import.meta.url)
const STATES = (JSON.parse(readFileSync(PROBE_URL, 'utf8')) as { states: Record<string, unknown> })
	.states

// The channel's own clock, which kit adds so an effect moves between ticks: the demo had none.
type ChannelClock = 'age' | 'lapse' | 'start_tick' | 'tick' | 'time'

function without_span({
	span: _span,
	letter_ms: _letter_ms,
	start_tick: _start_tick,
	age: _age,
	lapse: _lapse,
	time: _time,
	tick: _tick,
	...rest
}: Channel): Omit<Channel, ChannelClock | 'letter_ms' | 'span'> {
	return rest
}

// The state as the demo probe recorded it: channels without their span, pace (the demo typed at one)
// and own clock, the summary, the total.
// Compared as JSON, an absent icon reads as the demo's.
function recorded(state: ThemeState): unknown {
	const { notice, notice_text, progress, row, busy, latest, since, last_start, busy_ticks, done } =
		state
	const channels = {
		notice: without_span(notice),
		notice_text: without_span(notice_text),
		progress: without_span(progress),
		row: without_span(row),
	}
	const summary = { busy, latest, since, last_start, busy_ticks, done, total: state.event.total }

	return { ...channels, ...summary }
}

describe('run_board_theme_host_state.state_of against the demo host', () => {
	it('gives every recorded channel and summary the demo gave', () => {
		const keys = Object.keys(STATES)
		const states = keys.map((key) => {
			const event = HOST.events[key.slice(0, 1) as 'a' | 'i' | 'n' | 'p' | 'r']
			const state = state_of(HOST.layout, event, Number(key.slice(1)))

			return [key, recorded(state)]
		})

		// Compared field by field, in any order: an absent icon reads as the demo's.
		expect(keys).toHaveLength(75)
		expect(Object.fromEntries(states)).toEqual(STATES)
	})

	it('peaks a NOTICE eighty ticks after it starts, whatever its length', () => {
		const at_peak = state_of(HOST.layout, HOST.events.n, 10 + PEAK_TICKS - 1)

		expect(at_peak.notice).toMatchObject({ is_typing: false, cooled: 0, total: PEAK_TICKS })
		expect(at_peak.notice_text.is_typing).toBe(false)
		expect(at_peak.latest).toBe('notice')
	})
})

// An event's own clock (`aged`): smoothness on, an event starts at its own moment, a fraction of a tick
// in; its age, lapse, time and tick are read on its own ticks, and `start_tick` seeds its tables.
function at(start: number, time: number): Channel {
	const timeline = { notice: [], progress: [{ start, text: 'abc' }], row: [] }

	return state_of(HOST.layout, timeline, time).progress
}

describe('run_board_theme_host_state.state_of — an event’s own clock', () => {
	it('reads a fractional start on the event’s own ticks', () => {
		expect(at(10.5, 12.25)).toMatchObject({
			start: 10.5,
			start_tick: 10,
			age: 1,
			lapse: 0.75,
			time: 11.75,
			tick: 11,
		})
	})

	it('keeps the run’s time as it is for a whole start', () => {
		expect(at(10, 12.25)).toMatchObject({
			start_tick: 10,
			age: 2,
			lapse: 0.25,
			time: 12.25,
			tick: 12,
		})
	})
})

describe('run_board_theme_host_state timing', () => {
	it('keeps the demo host’s timing constants', () => {
		const host = run_board_theme_host_state
		const timing = [host.TICK_MS, host.PEAK_TICKS, host.GAP_TICKS, host.NORMAL_FROM, host.LINGER]
		const trace = [host.TRACE_ON, host.TRACE_EVERY, host.TRACE_END, host.NOTICE_END, host.FAR]

		expect(timing).toStrictEqual([50, 80, 40, 5000, 0])
		expect(trace).toStrictEqual([20, 40, 100, 120, 9999])
	})
})

describe('run_board_theme_host_state.channel', () => {
	const span = { y: 0, x: 0, end: 6 }

	it('has not started before its first message', () => {
		expect(channel('row', [{ start: 5, text: 'abc' }], { span, time: 4 })).toMatchObject({
			index: -1,
			is_typing: false,
			cooled: FAR,
			start: -FAR,
		})
	})

	it('types a letter a tick, cut to its span, then cools from the tick the last letter lands', () => {
		const messages = [{ start: 5, text: 'abcdefgh', icon: '> ' }]

		expect(channel('progress', messages, { span, time: 6 })).toMatchObject({
			length: 2,
			is_typing: true,
			cooled: 0,
		})
		expect(channel('progress', messages, { span, time: 9 })).toMatchObject({
			length: 5,
			total: 5,
			is_typing: false,
			cooled: 0,
			text: 'abcde',
			icon: '> ',
		})
		expect(channel('progress', messages, { span, time: 12 }).cooled).toBe(3)
	})
})

describe('run_board_theme_host_state.channel at a pace of its own', () => {
	const span = { y: 0, x: 0, end: 6 }
	const messages = [{ start: 0, text: 'abcdef' }]
	const fast = { span, letter_ms: 25 }

	it('types a letter at a time between ticks', () => {
		expect(channel('row', messages, { ...fast, time: 1 })).toHaveLength(3)
		expect(channel('row', messages, { ...fast, time: 1.5 })).toHaveLength(4)
		expect(channel('row', messages, { span, time: 2.5, letter_ms: 80 })).toHaveLength(2)
	})

	it('cools from the tick whose boundary shows it whole', () => {
		expect(channel('row', messages, { ...fast, time: 2.4 })).toMatchObject({
			length: 5,
			is_typing: false,
			cooled: 0,
			letter_ms: 25,
		})
		expect(channel('row', messages, { ...fast, time: 4 }).cooled).toBe(2)
	})
})

describe('run_board_theme_host_state.letters_at', () => {
	const { LETTER_MS, letters_at, typing_ticks } = run_board_theme_host_state

	it('shows a letter at once and one a tick at the board’s pace, none before the start', () => {
		expect(LETTER_MS).toBe(50)
		expect([-1, 0, 0.9, 1, 4].map((time) => letters_at(time))).toStrictEqual([0, 1, 1, 2, 5])
	})

	it('shows letters that fall in one tick one at a time across it, the boundaries as before', () => {
		expect([0, 0.5, 1, 1.5, 2].map((time) => letters_at(time, 25))).toStrictEqual([1, 2, 3, 4, 5])
		expect([0, 0.5, 1, 1.5].map((time) => letters_at(time, 25, 0))).toStrictEqual([0, 1, 2, 3])
	})

	it('counts the ticks a typing takes through the tick that shows it whole', () => {
		expect([0, 1, 5].map((letters) => typing_ticks(letters))).toStrictEqual([0, 1, 5])
		expect(typing_ticks(5, 25)).toBe(3)
		expect(typing_ticks(5, 80)).toBe(8)
	})
})

describe('run_board_theme_host_state counts', () => {
	it('sums the ticks spent typing and the held notice’s fixed length', () => {
		const span = { y: 0, x: 0, end: 10 }

		expect(total_of('abcdefghijkl', span)).toBe(9)
		expect(
			typed_ticks(
				[
					{ start: 0, text: 'abc' },
					{ start: 10, text: 'ab' },
				],
				span,
				11,
			),
		).toBe(5)
		expect(held([{ start: 3, text: 'x' }])).toStrictEqual([
			{ start: 3, text: 'x', ticks: PEAK_TICKS },
		])
		expect(ticks_of(HOST.layout, HOST.events.i, FAR)).toBe(0)
	})

	it('reads a channel active while it types and `tail` ticks after, and counts what finished', () => {
		const state = state_of(HOST.layout, HOST.events.n, 10 + PEAK_TICKS + NOTICE_END - 2)

		expect(active(state.notice, NOTICE_END)).toBe(true)
		expect(active(state.notice, TRACE_END)).toBe(false)
		expect(finished(state.notice)).toBe(1)
		expect(finished(state.progress)).toBe(0)
	})
})

describe('run_board_theme_host_state a NOTICE typed from a delay of its own', () => {
	const { next_letter } = run_board_theme_host_state
	const START = 10
	const DELAY = 6
	const TYPED_AT = START + DELAY
	const DELAYED = {
		notice: [{ start: START, text: 'CALL RECEIVED' }],
		progress: [],
		row: [],
	}

	function notice_at(time: number): ThemeState {
		return state_of(HOST.layout, DELAYED, time, { notice_typed_from: DELAY })
	}

	it('shows no letter and no typing before the delay, its first letter landing at it', () => {
		const waiting = notice_at(TYPED_AT - 1)

		expect(notice_at(START).notice_text).toMatchObject({ length: 0, is_typing: false })
		expect(waiting.notice_text).toMatchObject({ length: 0, is_typing: false })
		expect(next_letter(waiting)).toBe(TYPED_AT)
	})

	it('types from the delay on', () => {
		expect(notice_at(TYPED_AT).notice_text).toMatchObject({ length: 1, is_typing: true })
		expect(notice_at(TYPED_AT + 1).notice_text).toMatchObject({ length: 2, is_typing: true })
	})
})
