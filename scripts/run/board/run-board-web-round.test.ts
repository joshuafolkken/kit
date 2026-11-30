import { describe, expect, it } from 'vitest'
import type { CueName } from './run-board-sound-cues'
import type { BoardGather } from './run-board-state'
import { run_board_web_round, type WebRound } from './run-board-web-round'
import { run_board_wire_fixture } from './run-board-wire-fixture'
import {
	run_board_wire_message,
	type Change,
	type Hello,
	type Launch,
} from './run-board-wire-message'
import { run_board_wire_relay, type Sender } from './run-board-wire-relay'

// joshuafolkken/kit#9182: a browser's rounds are its server's hello and each change after it laid over
// it; the browser decides from the rounds alone which cue to sound, and a browser joining after a cue
// sounds none of it.

const { bare, framed_round } = run_board_wire_fixture
const LAUNCH: Launch = { theme: '', icons: undefined, sound: true, folded: [] }
const CUES: ReadonlyArray<CueName | undefined> = [undefined, 'launch', undefined, 'drain', 'launch']
const JOIN_AT = 2

function with_cue(round: BoardGather, cue: CueName | undefined): BoardGather {
	if (round.display === undefined) throw new Error('the round carries no frame')

	return { ...round, display: { ...round.display, cue } }
}

// The server's side: each round projected once and its change said, counted.
function server_texts(rounds: ReadonlyArray<BoardGather>): Array<string | undefined> {
	const count = run_board_wire_relay.count_of()
	const sender = run_board_wire_relay.sender_of()

	return rounds.map((round) =>
		run_board_wire_relay.change_of(sender, run_board_wire_relay.projected(count, round, bare)),
	)
}

function hello_of(sender: Sender): Hello {
	const round = sender.previous === undefined ? undefined : { ...sender.previous }

	return JSON.parse(
		run_board_wire_message.hello_text({ seq: sender.seq, launch: LAUNCH }, round),
	) as Hello
}

async function cue_drawn(web: WebRound): Promise<CueName | undefined> {
	const round = await web.gather('background')

	return round.display?.cue
}

async function drawn(web: WebRound): Promise<BoardGather> {
	return await web.gather('background')
}

// The cues `web` sounds as it takes each of `texts` and redraws.
async function heard_over(
	web: WebRound,
	texts: ReadonlyArray<string | undefined>,
): Promise<Array<CueName>> {
	const heard: Array<CueName> = []

	for (const text of texts) {
		if (text !== undefined) web.take(JSON.parse(text) as Change)
		// eslint-disable-next-line no-await-in-loop -- each redraw follows the round just taken
		heard.push(...[await cue_drawn(web)].filter((cue) => cue !== undefined))
	}

	return heard
}

describe('run_board_web_round — the browser decides its cues from the rounds', () => {
	it('sounds every cue once for a browser there from the first round', async () => {
		const base = await framed_round()
		const web = run_board_web_round.web_round_of()
		const texts = server_texts(CUES.map((cue) => with_cue(base, cue)))

		expect(await heard_over(web, texts)).toStrictEqual(['launch', 'drain', 'launch'])
	})

	it('sounds no cue decided before a browser joined', async () => {
		const base = await framed_round()
		const count = run_board_wire_relay.count_of()
		const sender = run_board_wire_relay.sender_of()
		const rounds = CUES.map((cue) => with_cue(base, cue))

		for (const round of rounds.slice(0, JOIN_AT)) {
			run_board_wire_relay.change_of(sender, run_board_wire_relay.projected(count, round, bare))
		}

		const web = run_board_web_round.web_round_of()

		web.take(hello_of(sender))

		expect(await cue_drawn(web)).toBeUndefined()
	})
})

describe('run_board_web_round — the rounds it draws', () => {
	it('answers false on a change that does not follow, and draws the last whole round', async () => {
		const web = run_board_web_round.web_round_of()
		const [first = ''] = server_texts([await framed_round()])

		web.take(JSON.parse(first) as Change)

		expect(web.take({ seq: JOIN_AT + 1 })).toBe(false)
		const round = await drawn(web)

		expect(round.data).toBeDefined()
	})

	it('waits for the first round before the first redraw', async () => {
		const web = run_board_web_round.web_round_of()
		const waiting = drawn(web)
		const [first = ''] = server_texts([await framed_round()])

		web.take(JSON.parse(first) as Change)
		const round = await waiting

		expect(round.display).toBeDefined()
	})
})
