import type { BoardGather, BoardPorts } from './run-board-state'
import type { WireRound } from './run-board-wire'
import type { Hello, RoundMessage } from './run-board-wire-message'
import { run_board_wire_relay, type Ear } from './run-board-wire-relay'

// joshuafolkken/kit#9182: a browser board's rounds (`BoardPorts.gather`): the parts its server sent
// (`run-board-serve-wire.ts`), the latest of each kept, reassembled at each redraw as a terminal
// reassembles its own (`run-board-wire-relay.ts` → `received`). The first redraw waits for the first
// round; every later one takes the latest at once. A `hello` — the socket opened again — starts a
// joining ear, so a cue decided before it is not sounded.

interface WebRoundState {
	ear: Ear
	wire: WireRound | undefined
	waiting: Array<() => void>
}

interface WebRound {
	take: (message: Hello | RoundMessage) => void
	gather: BoardPorts['gather']
}

function is_whole(parts: {
	[Part in keyof WireRound]: WireRound[Part] | undefined
}): parts is WireRound {
	return parts.fast !== undefined && parts.slow !== undefined
}

// The parts a message brings over the last; a first message without both leaves none.
function joined(wire: WireRound | undefined, message: Partial<WireRound>): WireRound | undefined {
	// A decoded message carries no part it left out, so a spread keeps the last of each.
	const { fast, slow } = { ...wire, ...message }
	const parts = { fast, slow }

	return is_whole(parts) ? parts : wire
}

function take(state: WebRoundState, message: Hello | RoundMessage): void {
	if (message.type === 'hello') state.ear.is_joining = true
	state.wire = joined(state.wire, message)
	if (state.wire === undefined) return
	for (const resolve of state.waiting.splice(0)) resolve()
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
		ear: run_board_wire_relay.ear_of(true),
		wire: undefined,
		waiting: [],
	}

	return {
		take: (message) => {
			take(state, message)
		},
		gather: async () => await gather(state),
	}
}

const run_board_web_round = { web_round_of }

export { run_board_web_round }
export type { WebRound }
