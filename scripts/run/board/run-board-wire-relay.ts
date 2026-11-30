import type { CueName } from './run-board-sound-cues'
import type { BoardGather, BoardPorts } from './run-board-state'
import { run_board_wire, type Mask, type WireCue, type WireRound } from './run-board-wire'
import { run_board_wire_diff } from './run-board-wire-diff'
import { run_board_wire_message, type Change } from './run-board-wire-message'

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
	const { cue } = wire
	const name = cue !== undefined && is_unheard(ear, cue) ? cue.name : undefined

	ear.heard = cue?.round ?? ear.heard
	ear.is_joining = false

	return name
}

// What a sender keeps: the projection it last said, and how many changes it has said. One for a server
// whatever its viewers, one in a terminal's relay.
interface Sender {
	previous: WireRound | undefined
	seq: number
}

// What a receiver keeps: the projection the changes so far make, and the count it is at.
interface Follower {
	wire: WireRound | undefined
	seq: number
}

function sender_of(): Sender {
	return { previous: undefined, seq: 0 }
}

function follower_of(): Follower {
	return { wire: undefined, seq: 0 }
}

// The text of what changed since the projection the sender last said — the whole of it the first
// time — counted; none where nothing did.
function change_of(sender: Sender, wire: WireRound): string | undefined {
	const change = run_board_wire_diff.diff(sender.previous, wire)

	sender.previous = wire
	if (change === undefined) return undefined
	sender.seq += 1

	return run_board_wire_message.change_text(sender.seq, change)
}

// A change laid over what the follower holds; false, holding nothing, where one was missed.
function followed(follower: Follower, change: Change): boolean {
	if (change.seq !== follower.seq + 1) {
		follower.wire = undefined

		return false
	}

	follower.seq = change.seq
	const round = run_board_wire_message.round_of(change)

	follower.wire = run_board_wire_diff.merge(follower.wire, round) as WireRound

	return true
}

// The round projected, as a server sends it.
function projected(count: CueCount, round: BoardGather, mask: Mask): WireRound {
	return run_board_wire.project(round, counted(count, round), mask)
}

// The round a wire round draws as, its cue sounded once.
function received(ear: Ear, wire: WireRound): BoardGather {
	return run_board_wire.reassemble(wire, heard(ear, wire))
}

interface Relay {
	count: CueCount
	ear: Ear
	sender: Sender
	follower: Follower
}

// One round through the whole way a browser's takes: projected, diffed against the last, the change's
// text read back as a browser reads it and laid over what the follower holds, reassembled.
function relayed_round(relay: Relay, round: BoardGather, mask: Mask): BoardGather {
	const wire = projected(relay.count, round, mask)
	const text = change_of(relay.sender, wire)

	if (text !== undefined) followed(relay.follower, JSON.parse(text) as Change)

	// The follower holds a round once the first change, the whole projection, is laid.
	return received(relay.ear, relay.follower.wire ?? wire)
}

// The terminal's gather through the projection, the diff and its patch, and the reassembly, so the
// terminal draws from what a browser draws from and a fault anywhere on that way shows here too. A
// round no worker posted — one a single frame or a test reads where it draws — carries the run's own
// read the draw steps over, and crosses no wire: it is drawn as read.
function relayed(gather: BoardPorts['gather'], mask: Mask): BoardPorts['gather'] {
	const relay = {
		count: count_of(),
		ear: ear_of(false),
		sender: sender_of(),
		follower: follower_of(),
	}

	return async (pace) => {
		const round = await gather(pace)

		if (round.data === undefined) return round

		return relayed_round(relay, round, mask)
	}
}

const run_board_wire_relay = {
	change_of,
	count_of,
	ear_of,
	followed,
	follower_of,
	projected,
	received,
	relayed,
	sender_of,
}

export { run_board_wire_relay }
export type { CueCount, Ear, Follower, Sender }
