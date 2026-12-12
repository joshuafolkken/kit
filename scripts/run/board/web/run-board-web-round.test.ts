import type { BoardGather } from '#scripts/run/board/run-board-state'
import type { CueName } from '#scripts/run/board/sound/run-board-sound-cues'
import { run_board_wire_fixture } from '#scripts/run/board/wire/run-board-wire-fixture'
import {
	run_board_wire_message,
	type Change,
	type Hello,
	type Launch,
} from '#scripts/run/board/wire/run-board-wire-message'
import {
	run_board_wire_relay,
	type CueCount,
	type Sender,
} from '#scripts/run/board/wire/run-board-wire-relay'
import { describe, expect, it } from 'vitest'
import { run_board_web_round, type WebRound } from './run-board-web-round'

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

// The cues `web` draws over `count` redraws in a row, none taken between.
async function cues_drawn(web: WebRound, count: number): Promise<Array<CueName | undefined>> {
	const cues: Array<CueName | undefined> = []

	for (let call = 0; call < count; call += 1) {
		// eslint-disable-next-line no-await-in-loop -- each redraw follows the last
		cues.push(await cue_drawn(web))
	}

	return cues
}

// A server's count and sender, one round said at a time.
interface Server {
	count: CueCount
	sender: Sender
}

function server_of(): Server {
	return { count: run_board_wire_relay.count_of(), sender: run_board_wire_relay.sender_of() }
}

function said(server: Server, round: BoardGather): string | undefined {
	const wire = run_board_wire_relay.projected(server.count, round, bare)

	return run_board_wire_relay.change_of(server.sender, wire)
}

function said_change(server: Server, round: BoardGather): Change {
	const text = said(server, round)

	if (text === undefined) throw new Error('the round changed nothing')

	return JSON.parse(text) as Change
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

describe('run_board_web_round — a cue decided after a hello sounds once', () => {
	it('sounds once a cue decided after the hello, before the first redraw', async () => {
		const base = await framed_round()
		const server = server_of()
		const web = run_board_web_round.web_round_of()

		said(server, with_cue(base, 'launch'))
		web.take(hello_of(server.sender))
		web.take(said_change(server, with_cue(base, 'drain')))

		expect(await cues_drawn(web, 2)).toStrictEqual(['drain', undefined])
	})

	it('sounds once a cue decided after the hello and its first redraw', async () => {
		const base = await framed_round()
		const server = server_of()
		const web = run_board_web_round.web_round_of()

		said(server, with_cue(base, 'launch'))
		web.take(hello_of(server.sender))
		const joined = await cue_drawn(web)

		web.take(said_change(server, with_cue(base, 'drain')))

		expect([joined, ...(await cues_drawn(web, 2))]).toStrictEqual([undefined, 'drain', undefined])
	})
})

// The page takes its rounds under the splash: a cue decided before the splash was passed is not
// sounded, and one decided after it is.
describe('run_board_web_round.seen — the splash passed', () => {
	it('marks the cue of the round in hand heard, and sounds the next', async () => {
		const base = await framed_round()
		const server = server_of()
		const web = run_board_web_round.web_round_of()

		web.take(hello_of(server.sender))
		web.take(said_change(server, with_cue(base, 'launch')))
		web.seen()
		const at_click = await cue_drawn(web)

		web.take(said_change(server, with_cue(base, 'drain')))

		expect([at_click, await cue_drawn(web)]).toStrictEqual([undefined, 'drain'])
	})

	it('changes nothing before the first round', async () => {
		const base = await framed_round()
		const server = server_of()
		const web = run_board_web_round.web_round_of()

		web.seen()
		web.take(hello_of(server.sender))
		web.take(said_change(server, with_cue(base, 'launch')))

		expect(await cue_drawn(web)).toBe('launch')
	})
})

describe('run_board_web_round — a hello again or with no cue', () => {
	it('sounds a cue decided after a first hello that carried none', async () => {
		const base = await framed_round()
		const server = server_of()
		const web = run_board_web_round.web_round_of()

		web.take(hello_of(server.sender))
		web.take(said_change(server, with_cue(base, undefined)))
		const quiet = await cue_drawn(web)

		web.take(said_change(server, with_cue(base, 'launch')))

		expect([quiet, await cue_drawn(web)]).toStrictEqual([undefined, 'launch'])
	})

	it('replays no heard cue on a reconnect, and sounds the next', async () => {
		const base = await framed_round()
		const server = server_of()
		const web = run_board_web_round.web_round_of()

		web.take(hello_of(server.sender))
		web.take(said_change(server, with_cue(base, 'launch')))
		const first = await cue_drawn(web)

		web.take(hello_of(server.sender))
		const rejoined = await cue_drawn(web)

		web.take(said_change(server, with_cue(base, 'drain')))

		expect([first, rejoined, await cue_drawn(web)]).toStrictEqual(['launch', undefined, 'drain'])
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
