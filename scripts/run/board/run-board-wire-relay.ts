import type { CueName } from './run-board-sound-cues'
import type { BoardGather, BoardPorts } from './run-board-state'
import { run_board_wire, type Mask, type WireCue, type WireRound } from './run-board-wire'

// joshuafolkken/kit#9182: a round's cue counted where rounds are projected, and heard once where they
// are reassembled (`run-board-wire.ts`), and the terminal's own round put through both. A projector
// counts every round that decides a cue, and the projection carries the last cue with its count, so a
// round sent again — to a browser joining — sounds nothing already heard. An ear sounds a cue whose
// count it has not heard; a joining one — a browser's first round after its socket opens — sounds
// none, since the cue was decided before it was there.

interface CueCount {
	round: number
	last: WireCue | undefined
}

interface Ear {
	heard: number | undefined
	is_joining: boolean
}

function count_of(): CueCount {
	return { round: 0, last: undefined }
}

function ear_of(is_joining: boolean): Ear {
	return { heard: undefined, is_joining }
}

// The last cue a round decided, `round`'s own counted.
function counted(count: CueCount, round: BoardGather): WireCue | undefined {
	const name = round.display?.cue

	if (name === undefined) return count.last
	count.round += 1
	count.last = { name, round: count.round }

	return count.last
}

// The cue `wire` brings that `ear` has not heard; none on a joining ear's first round.
function is_unheard(ear: Ear, cue: WireCue): boolean {
	return cue.round !== ear.heard && !ear.is_joining
}

function heard(ear: Ear, wire: WireRound): CueName | undefined {
	const { cue } = wire.slow
	const name = cue !== undefined && is_unheard(ear, cue) ? cue.name : undefined

	ear.heard = cue?.round ?? ear.heard
	ear.is_joining = false

	return name
}

// The round projected, as a server sends it.
function projected(count: CueCount, round: BoardGather, mask: Mask): WireRound {
	return run_board_wire.project(round, counted(count, round), mask)
}

// The round a wire round draws as, its cue sounded once.
function received(ear: Ear, wire: WireRound): BoardGather {
	return run_board_wire.reassemble(wire, heard(ear, wire))
}

// The terminal's gather through the projection and its reassembly, so the terminal draws from what a
// browser draws from. A round no worker posted — one a single frame or a test reads where it draws —
// carries the run's own read the draw steps over, and crosses no wire: it is drawn as read.
function relayed(gather: BoardPorts['gather'], mask: Mask): BoardPorts['gather'] {
	const count = count_of()
	const ear = ear_of(false)

	return async (pace) => {
		const round = await gather(pace)

		if (round.data === undefined) return round

		return received(ear, projected(count, round, mask))
	}
}

const run_board_wire_relay = { count_of, ear_of, projected, received, relayed }

export { run_board_wire_relay }
export type { CueCount, Ear }
