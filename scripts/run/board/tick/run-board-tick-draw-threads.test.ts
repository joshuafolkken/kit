import { run_board_draw_ask, type DrawSink } from '#scripts/run/board/run-board-draw-ask'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import type { KeyInput } from '#scripts/run/board/run-board-keys'
import type { BoardRow } from '#scripts/run/board/run-board-layout'
import { run_board_mouse } from '#scripts/run/board/run-board-mouse'
import type { BoardState } from '#scripts/run/board/run-board-state'
import {
	run_board_theme_events,
	type BoardEvent,
} from '#scripts/run/board/theme/run-board-theme-events'
import { describe, expect, it } from 'vitest'
import { run_board_tick } from './run-board-tick'
import type { DrawPorts } from './run-board-tick-draw'

// joshuafolkken/kit#9216: a live terminal board's base is drawn either on its worker, through ports
// rebuilt from what the board's read (`run-board-draw-ask.ts` → `rebuilt`), or on the board's own thread
// through its clickable ports (`run-board-mouse.ts` → `clickable`). Both must key a row alike: a notice
// citing an issue keyed by the link one drew and the other not was typed again each time the drawing
// thread changed, so the theme played its NOTICE again and again.

const { LOCAL, START, drawn_from, harness, plan_titled } = run_board_fixture
const { FRESH_STATE, layout_for } = run_board_tick
const { rebuilt, setting_of } = run_board_draw_ask
const SECOND = 1000
const RUNNING: ReadonlyArray<BoardRow> = [
	{ number: 1, title: undefined, kind: undefined, state: 'running', status: undefined, waits: [] },
]
const MERGED: ReadonlyArray<BoardRow> = [
	{ number: 1, title: undefined, kind: undefined, state: 'merged', status: undefined, waits: [] },
]
const KEYS: KeyInput = {
	is_tty: true,
	raw: () => undefined,
	listen: () => undefined,
	close: () => undefined,
	interrupt: () => undefined,
}

type Drawer = 'board' | 'worker'

// The board's own ports — clickable, its rows typed — and the ports its worker rebuilds from them,
// linking through the board's link before the board marked it.
function ports_of(drawer: Drawer): DrawPorts {
	const { ports } = harness(LOCAL, [])
	const typed = { ...ports, is_tty: true, types_rows: true, sound: (): boolean => true }
	const board = run_board_mouse.clickable({ ...typed, keys: KEYS })

	if (drawer === 'board') return board
	const sink: DrawSink = { hits: { current: { hits: [], columns: 0 } } }

	return rebuilt(structuredClone(setting_of(board)), sink, ports.link)
}

// No lane at second 0, one running at 1 (a launch, no notice), the same lane merged after (the notice).
function drawn_through(ports: DrawPorts, state: BoardState, second: number): BoardState {
	const active = [[], RUNNING][second] ?? MERGED
	const run_layout = { ...layout_for(state, LOCAL, START), active }
	const now_ms = START + second * SECOND

	return drawn_from(state, LOCAL, { ports, now_ms }, run_layout)
}

function drawn_by(drawer: Drawer, state: BoardState, second: number): BoardState {
	return drawn_through(ports_of(drawer), state, second)
}

// The links a click opens on the frame `drawer` draws over the round the notice sounds on.
function link_hits_of(drawer: Drawer): Array<string> {
	const planned = { ...FRESH_STATE, plan: plan_titled('a'), run_started_ms: LOCAL.started_ms }
	const ports = ports_of(drawer)

	const launched = drawn_through(ports, drawn_by('board', planned, 0), 1)

	drawn_through(ports, launched, 2)

	return (ports.hits?.current.hits ?? [])
		.map((hit) => hit.action)
		.filter((action) => action.startsWith('https://'))
}

// The events the theme run is told of over the seconds `drawers` draw in turn after the base frame,
// whose run has no row yet; the row that launches next is no notice (joshuafolkken/kit#9311), the lane
// that ends after it sounds one.
function moment_of(at_ms: number): number {
	return run_board_theme_events.tick_of(at_ms, START)
}

function events_over(drawers: ReadonlyArray<Drawer>): ReadonlyArray<BoardEvent> {
	const planned = { ...FRESH_STATE, plan: plan_titled('a'), run_started_ms: LOCAL.started_ms }
	let state = drawn_by('board', planned, 0)
	let events = run_board_theme_events.NO_EVENTS

	for (const [second, drawer] of drawers.entries()) {
		state = drawn_by(drawer, state, second + 1)
		events = run_board_theme_events.observed(events, state.typing.lines, moment_of, {})
	}

	return events
}

function notice_count(events: ReadonlyArray<BoardEvent>): number {
	return events.filter((event) => event.name === 'notice').length
}

describe('run_board_tick_draw typing across the board and its worker', () => {
	it('raises one NOTICE for a notice citing an issue, the worker drawing first', () => {
		expect(notice_count(events_over(['worker', 'board', 'worker', 'board']))).toBe(1)
	})

	it('raises one NOTICE for a notice citing an issue, the board drawing first', () => {
		expect(notice_count(events_over(['board', 'worker', 'board', 'worker']))).toBe(1)
	})

	it('raises each row its one event, of every kind, whichever thread draws it', () => {
		const events = events_over(['worker', 'board', 'board', 'worker', 'board'])
		const rows = events.map((event) => event.key.slice(0, event.key.lastIndexOf('@')))

		expect(new Set(events.map((event) => event.name))).toStrictEqual(
			new Set(['notice', 'row', 'progress']),
		)
		expect(new Set(rows).size).toBe(rows.length)
	})

	it('gives a base the worker drew the link click spans of the board drawing it itself', () => {
		const board = link_hits_of('board')

		expect(board).not.toStrictEqual([])
		expect(link_hits_of('worker')).toStrictEqual(board)
	})

	it('raises one event per row on either thread alone', () => {
		expect(notice_count(events_over(['worker', 'worker', 'worker']))).toBe(1)
		expect(notice_count(events_over(['board', 'board', 'board']))).toBe(1)
	})
})
