import type { BoardDisplay } from '#scripts/run/board/run-board-display'
import type { BoardGather, BoardPorts } from '#scripts/run/board/run-board-state'
import type { CueName } from '#scripts/run/board/sound/run-board-sound-cues'
import { describe, expect, it } from 'vitest'
import { run_board_wire_fixture } from './run-board-wire-fixture'
import type { Change } from './run-board-wire-message'
import { run_board_wire_relay, type Sender } from './run-board-wire-relay'

// joshuafolkken/kit#9182: a change laid over the round a follower holds makes the next round the sender
// projected; a gone field is said `null`, an appended row by its key with the list's order whole; a
// cue is sounded once by whoever draws it.

const relay = run_board_wire_relay
const { bare, framed_round } = run_board_wire_fixture
const APPENDED = 9999
// The redraws a terminal takes on each round: a repaint between seconds draws the same round again.
const CALLS_PER_ROUND = 2
const NO_CHANGE: Change = { seq: 0 }

function said(sender: Sender, round: BoardGather): Change | undefined {
	const text = relay.change_of(sender, relay.projected(relay.count_of(), round, bare))

	return text === undefined ? undefined : (JSON.parse(text) as Change)
}

function shown(round: BoardGather): BoardDisplay {
	if (round.display === undefined) throw new Error('the round carries no frame')

	return round.display
}

// `round` with a copy of its first unreached row appended, numbered `number`.
function appended(round: BoardGather, number: number): BoardGather {
	const display = shown(round)
	const { layout } = display.header
	const unreached = [
		...layout.unreached,
		...layout.unreached.slice(0, 1).map((row) => ({ ...row, number })),
	]
	const header = { ...display.header, layout: { ...layout, unreached } }

	return { ...round, display: { ...display, header } }
}

function with_cue(round: BoardGather, cue: CueName | undefined): BoardGather {
	return { ...round, display: { ...shown(round), cue } }
}

// A gather that hands each of `rounds` over for `CALLS_PER_ROUND` redraws, as the worker's gatherer
// does: its cue on the first hand-over alone (`run-board-gather-thread.ts` → `take_cue`).
function repainting(rounds: ReadonlyArray<BoardGather>): BoardPorts['gather'] {
	let calls = 0

	return async () => {
		const round = rounds[Math.floor(calls / CALLS_PER_ROUND)]
		const is_repaint = calls % CALLS_PER_ROUND !== 0

		calls += 1
		if (round === undefined) throw new Error('no round left')

		return is_repaint ? with_cue(round, undefined) : round
	}
}

async function cue_of(gather: BoardPorts['gather']): Promise<CueName | undefined> {
	const round = await gather('background')

	return round.display?.cue
}

describe('run_board_wire_relay — a change makes the next snapshot', () => {
	it('lays the whole first round, then each change, into what the sender projected', async () => {
		const sender = relay.sender_of()
		const follower = relay.follower_of()
		const rounds = await run_board_wire_fixture.worker_rounds()
		const framed = await framed_round()

		for (const round of [...rounds, framed, appended(framed, APPENDED)]) {
			const change = said(sender, round)

			if (change !== undefined) expect(relay.followed(follower, change)).toBe(true)
			expect(follower.wire).toStrictEqual(sender.previous)
		}
	})

	it('says an appended row by its key and the list order whole', async () => {
		const sender = relay.sender_of()
		const round = await framed_round()

		said(sender, round)
		const change = said(sender, appended(round, APPENDED))

		expect(change?.['unreached']).toHaveProperty(String(APPENDED))
		expect(change?.['unreached_order']).toContain(APPENDED)
	})
})

describe('run_board_wire_relay — a gone field and a missed change', () => {
	it('says a gone field as null and the follower drops it', async () => {
		const sender = relay.sender_of()
		const follower = relay.follower_of()
		const round = await framed_round()

		relay.followed(follower, said(sender, { ...round, read_error: 'gh failed' }) ?? NO_CHANGE)
		const change = said(sender, { ...round, read_error: undefined })

		expect(change?.['read_error']).toBeNull()
		relay.followed(follower, change ?? NO_CHANGE)
		expect(follower.wire).not.toHaveProperty('read_error')
	})

	it('holds nothing once a change was missed', async () => {
		const follower = relay.follower_of()

		relay.followed(follower, said(relay.sender_of(), await framed_round()) ?? NO_CHANGE)

		expect(relay.followed(follower, { seq: follower.seq + CALLS_PER_ROUND })).toBe(false)
		expect(follower.wire).toBeUndefined()
	})
})

describe('run_board_wire_relay — a cue is heard once', () => {
	it('sounds each cue once through the terminal relay, a repeat cue each time decided', async () => {
		const base = await framed_round()
		const cues = [undefined, 'launch', undefined, 'drain', 'launch', 'launch'] as const
		const gather = relay.relayed(repainting(cues.map((cue) => with_cue(base, cue))), bare)
		const heard: Array<CueName> = []

		for (let call = 0; call < cues.length * CALLS_PER_ROUND; call += 1) {
			// eslint-disable-next-line no-await-in-loop -- each redraw follows the last
			const cue = await cue_of(gather)

			if (cue !== undefined) heard.push(cue)
		}

		expect(heard).toStrictEqual(['launch', 'drain', 'launch', 'launch'])
	})

	it('sounds a cue whose count the ear has not heard, and marks it heard', async () => {
		const wire = relay.projected(relay.count_of(), with_cue(await framed_round(), 'human'), bare)
		const ear = relay.ear_of()

		expect(relay.received(ear, wire).display?.cue).toBe('human')
		expect(ear).toStrictEqual({ heard: 1 })
	})

	it('sounds nothing for a cue whose count the ear has heard', async () => {
		const wire = relay.projected(relay.count_of(), with_cue(await framed_round(), 'human'), bare)

		expect(relay.received({ heard: 1 }, wire).display?.cue).toBeUndefined()
	})

	it('draws a round no worker posted as read, through no wire', async () => {
		const read: BoardGather = { ...(await framed_round()), data: undefined }

		expect(await relay.relayed(async () => read, bare)('background')).toBe(read)
	})
})
