import type { BoardGather, BoardPorts } from '#scripts/run/board/run-board-state'
import type { WireRound } from '#scripts/run/board/wire/run-board-wire'
import {
	run_board_wire_message,
	type Change,
	type Hello,
} from '#scripts/run/board/wire/run-board-wire-message'
import {
	run_board_wire_relay,
	type Ear,
	type Follower,
} from '#scripts/run/board/wire/run-board-wire-relay'

// joshuafolkken/kit#9182: a browser board's rounds (`BoardPorts.gather`): the round its server's
// `hello` carried, each change after it laid over it as a terminal lays its own
// (`run-board-wire-relay.ts` → `followed`), reassembled at each redraw (`received`). The first redraw
// waits for the first round; every later one takes the latest at once. A `hello` — the socket opened
// again — marks its own cue heard, so a cue decided before it is not sounded. A change whose count does
// not follow the last says one was missed: `take` answers false, the page opens its socket again for a
// whole round, and the board draws the last whole one meanwhile.
//
// The page takes its rounds while its splash still shows, so the board starts at the click with no wait
// on the network. As the splash is passed (`seen`) the cue of the round in hand is marked heard, as a
// hello's is: decided before the board was seen, it is not sounded.

interface WebRoundState {
	ear: Ear
	follower: Follower
	// The last whole round, drawn while the follower waits for a snapshot after a gap.
	wire: WireRound | undefined
	waiting: Array<() => void>
}

interface WebRound {
	take: (message: Change | Hello) => boolean
	seen: () => void
	gather: BoardPorts['gather']
}

// The hello's round taken whole, and its cue marked heard: decided before this socket opened, it is
// not sounded; any later one is.
function hello_taken(state: WebRoundState, hello: Hello): void {
	const wire = run_board_wire_message.round_of(hello) as WireRound | undefined

	state.ear.heard = wire?.cue?.round
	state.follower.wire = wire
	state.follower.seq = hello.seq
}

// The follower's round, where it holds one, drawn from here on, and every redraw waiting on one let go.
function settled(state: WebRoundState): void {
	state.wire = state.follower.wire ?? state.wire
	if (state.wire === undefined) return
	for (const resolve of state.waiting.splice(0)) resolve()
}

function take(state: WebRoundState, message: Change | Hello): boolean {
	if (run_board_wire_message.is_change(message)) {
		if (!run_board_wire_relay.followed(state.follower, message)) return false
	} else hello_taken(state, message)
	settled(state)

	return true
}

function seen(state: WebRoundState): void {
	state.ear.heard = state.wire?.cue?.round ?? state.ear.heard
}

async function latest_of(state: WebRoundState): Promise<WireRound> {
	if (state.wire !== undefined) return state.wire
	await new Promise<void>((resolve) => {
		state.waiting.push(resolve)
	})

	return await latest_of(state)
}

async function gather(state: WebRoundState): Promise<BoardGather> {
	return run_board_wire_relay.received(state.ear, await latest_of(state))
}

function web_round_of(): WebRound {
	const state: WebRoundState = {
		ear: run_board_wire_relay.ear_of(),
		follower: run_board_wire_relay.follower_of(),
		wire: undefined,
		waiting: [],
	}

	return {
		take: (message) => take(state, message),
		seen: () => {
			seen(state)
		},
		gather: async () => await gather(state),
	}
}

const run_board_web_round = { web_round_of }

export { run_board_web_round }
export type { WebRound }
