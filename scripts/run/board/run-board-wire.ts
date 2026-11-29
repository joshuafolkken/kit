import type { BoardDisplay, Carried, DisplayHeader } from './run-board-display'
import { run_board_fresh_reads } from './run-board-fresh-reads'
import type { GatherRead } from './run-board-gather'
import { run_board_machine_line } from './run-board-machine-line'
import type { CueName } from './run-board-sound-cues'
import { run_board_state, type BoardGather, type DataPost } from './run-board-state'
import { run_board_wire_fields, type SentDisplay, type SentHeader } from './run-board-wire-fields'
import { run_board_wire_rows, type WireLayout } from './run-board-wire-rows'

// joshuafolkken/kit#9182: **the one path from a round to what a board draws it from**, wherever it is
// drawn. A round (`BoardGather`) is projected onto what its draw reads — the allow-list
// (`run-board-wire-fields.ts`), its errors masked as the board masks a path — and reassembled into the
// round `run-board-tick-shown.ts` draws. A terminal does both in its own process (`relayed`); a served
// board's server projects, the codec carries it (`run-board-wire-codec.ts`) and each browser
// reassembles. The projection holds no clock and no per-viewer setting: the same round projects to the
// same value for every viewer, and the fast-changing machine samples ride apart from the rest.

const { DISPLAY_SENT, HEADER_SENT, picked } = run_board_wire_fields
const { FRESH_DATA } = run_board_state

// A round's cue and the count of the round that decided it, so every receiver sounds it once.
interface WireCue {
	name: CueName
	round: number
}

// The header as it crosses: its layout's rows trimmed (`run-board-wire-rows.ts`).
type WireHeader = Omit<SentHeader, 'layout'> & { layout: WireLayout }

interface WireDisplay extends Omit<SentDisplay, 'header'> {
	header: WireHeader
}

// The machine's samples, which move every second.
type WireFast = Pick<GatherRead, 'gauges' | 'usages' | 'budget_waits' | 'quotas'>

// The rest: whether the worker posted, the run it is for, the reads' failure, the frame and the cue.
interface WireSlow extends Pick<GatherRead, 'read_failed_ms' | 'read_error'> {
	is_posted: boolean
	run_started_ms?: number | undefined
	display?: WireDisplay | undefined
	cue?: WireCue | undefined
}

interface WireRound {
	fast: WireFast
	slow: WireSlow
}

// What hides a path's account name (`home-tilde.ts`), handed in where the projection runs.
type Mask = (text: string) => string

// The data a reassembled round carries: the run it is for, every read left as a fresh board's.
const FRESH_POST: DataPost = {
	run_started_ms: undefined,
	plan: undefined,
	known: FRESH_DATA.known,
	attempted_ms: undefined,
	fetched_ms: undefined,
	failed_ms: undefined,
	closed: FRESH_DATA.closed,
	closed_attempted_ms: undefined,
	closed_asked: FRESH_DATA.closed_asked,
	closed_answered_ms: undefined,
	thanks: FRESH_DATA.thanks,
	thanks_attempted_ms: undefined,
	rate_limit: undefined,
	rate_limit_attempted_ms: undefined,
	issue_count: undefined,
	issue_count_attempted_ms: undefined,
	pinned: undefined,
	pinned_attempted_ms: undefined,
	in_flight: [],
}
// The sound a reassembled frame leaves: the worker keeps its own.
const NO_CARRIED: Carried = {
	sound_snapshot: undefined,
	sound_pending: undefined,
	notice: undefined,
}
// The moment a reassembled header carries until the draw stamps its own (`run-board-tick-draw.ts`).
const UNSTAMPED_MS = 0

function masked(text: string | undefined, mask: Mask): string | undefined {
	return text === undefined ? undefined : mask(text)
}

function display_on_wire(display: BoardDisplay, mask: Mask): WireDisplay {
	const header = picked(display.header, HEADER_SENT)

	return {
		...picked(display, DISPLAY_SENT),
		header: {
			...header,
			plan_error: masked(header.plan_error, mask),
			layout: run_board_wire_rows.trimmed(header.layout),
		},
	}
}

function fast_of(round: GatherRead): WireFast {
	const { gauges, usages, budget_waits, quotas } = round

	return { gauges: run_board_machine_line.carried(gauges), usages, budget_waits, quotas }
}

function slow_of(round: BoardGather, cue: WireCue | undefined, mask: Mask): WireSlow {
	const { data, display } = round
	const failure = {
		read_failed_ms: round.read_failed_ms,
		read_error: masked(round.read_error, mask),
	}

	if (data === undefined) return { is_posted: false, ...failure }
	const shown = display === undefined ? undefined : display_on_wire(display, mask)

	return { is_posted: true, run_started_ms: data.run_started_ms, display: shown, cue, ...failure }
}

// The round as it crosses: `cue` is the last cue a round decided, with that round's count.
function project(round: BoardGather, cue: WireCue | undefined, mask: Mask): WireRound {
	return { fast: fast_of(round), slow: slow_of(round, cue, mask) }
}

function header_of(wire: WireRound, read: GatherRead, header: WireHeader): DisplayHeader {
	const { gauges, usages, budget_waits, quotas } = wire.fast
	const failure = { read_failed_ms: read.read_failed_ms, read_error: read.read_error }

	return {
		...header,
		layout: run_board_wire_rows.restored(header.layout),
		now_ms: UNSTAMPED_MS,
		machine: gauges,
		usages,
		budget_waits,
		quotas,
		...failure,
	}
}

function display_of(
	wire: WireRound,
	read: GatherRead,
	cue: CueName | undefined,
): BoardDisplay | undefined {
	const shown = wire.slow.display

	if (shown === undefined) return undefined
	const header = header_of(wire, read, shown.header)

	return { ...shown, header, cue, carried: NO_CARRIED }
}

// The round `run-board-tick-shown.ts` draws, `cue` sounded on it where its receiver has not yet.
function reassemble(wire: WireRound, cue: CueName | undefined): BoardGather {
	const { slow } = wire
	const read: GatherRead = {
		local: undefined,
		read_ms: undefined,
		idle_since: run_board_fresh_reads.NO_IDLE,
		...wire.fast,
		read_failed_ms: slow.read_failed_ms,
		read_error: slow.read_error,
	}

	if (!slow.is_posted) return read
	const data = { ...FRESH_POST, run_started_ms: slow.run_started_ms }

	return { ...read, data, display: display_of(wire, read, cue) }
}

const run_board_wire = { project, reassemble }

export { run_board_wire }
export type { Mask, WireCue, WireDisplay, WireFast, WireRound, WireSlow }
