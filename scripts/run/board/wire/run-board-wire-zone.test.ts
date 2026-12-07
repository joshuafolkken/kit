import type { BoardGather } from '#scripts/run/board/run-board-state'
import { run_board_tick } from '#scripts/run/board/tick/run-board-tick'
import { run_board_tick_shown } from '#scripts/run/board/tick/run-board-tick-shown'
import { afterEach, describe, expect, it } from 'vitest'
import { run_board_wire, type WireRound } from './run-board-wire'
import { run_board_wire_fixture } from './run-board-wire-fixture'
import { run_board_wire_relay } from './run-board-wire-relay'

// joshuafolkken/kit#9182: the payload is the same whatever the server's time zone, and holds no clock
// or date text — every instant crosses as a UTC count, and each drawer writes it in its own zone. The
// throughput rows are the one exemption the user ruled: computed in the server's zone and sent as
// computed, the same for every viewer.

const { bare, frame_of, framed_round } = run_board_wire_fixture
const UTC = 'UTC'
const TOKYO = 'Asia/Tokyo'
const LOS_ANGELES = 'America/Los_Angeles'
const ZONES = [UTC, TOKYO, LOS_ANGELES] as const
const EXEMPT = 'throughput'
const CLOCK_LIKE = /\b\d{1,2}:\d{2}\b|\b\d{2}[-/]\d{2}\b|\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/u
const ZONE_BEFORE = process.env['TZ']

afterEach(() => {
	process.env['TZ'] = ZONE_BEFORE
})

async function round_in(zone: string): Promise<BoardGather> {
	process.env['TZ'] = zone

	return await framed_round()
}

function encoded(round: BoardGather): string {
	return JSON.stringify(run_board_wire.project(round, undefined, bare))
}

// Every string in the payload, but under the exempt throughput rows, that reads as a clock or a date —
// walked from the top, so the exempt rows are skipped whole.
function clock_texts(text: string): Array<string> {
	const found: Array<string> = []

	JSON.stringify(JSON.parse(text), (key, value: unknown) => {
		if (key === EXEMPT) return undefined
		if (typeof value === 'string' && CLOCK_LIKE.test(value)) found.push(`${key}: ${value}`)

		return value
	})

	return found
}

describe('run_board_wire — no time zone and no clock on the wire', () => {
	it('encodes the same bytes in every server time zone', async () => {
		const texts: Array<string> = []

		for (const zone of ZONES) {
			// eslint-disable-next-line no-await-in-loop -- each zone's rounds run in that zone alone
			texts.push(encoded(await round_in(zone)))
		}

		expect(new Set(texts).size).toBe(1)
	})

	it('carries no clock or date text outside the throughput rows', async () => {
		const text = encoded(await round_in(UTC))

		expect(clock_texts(text)).toStrictEqual([])
	})

	it('draws in a browser in one zone what a terminal in that zone draws, sent from another', async () => {
		const sent = JSON.parse(encoded(await round_in(TOKYO))) as WireRound
		const terminal = await frame_of(await round_in(LOS_ANGELES), run_board_tick.tick)
		const received = run_board_wire_relay.received(run_board_wire_relay.ear_of(), sent)

		expect(await frame_of(received, run_board_tick_shown.tick)).toBe(terminal)
	})

	it('draws the zone it is drawn in, as the control that the zone matters', async () => {
		const round = await round_in(UTC)
		const utc = await frame_of(round, run_board_tick.tick)

		process.env['TZ'] = TOKYO

		expect(await frame_of(round, run_board_tick.tick)).not.toBe(utc)
	})
})
