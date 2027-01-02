import type { BudgetWait } from '#scripts/gate/core-wait'
import type { BoardDisplay, Carried, DisplayHeader } from '#scripts/run/board/run-board-display'
import { run_board_fresh_reads } from '#scripts/run/board/run-board-fresh-reads'
import type { GatherRead } from '#scripts/run/board/run-board-gather'
import {
	run_board_machine_line,
	type MachineGauges,
} from '#scripts/run/board/run-board-machine-line'
import {
	run_board_state,
	type BoardGather,
	type DataPost,
} from '#scripts/run/board/run-board-state'
import type { CueName } from '#scripts/run/board/sound/run-board-sound-cues'
import { run_board_wire_diff } from './run-board-wire-diff'
import type { SentHeader } from './run-board-wire-fields'
import { run_board_wire_frame, type Mask, type WireFrame } from './run-board-wire-frame'
import { run_board_wire_maps, type WireUsages } from './run-board-wire-maps'

// joshuafolkken/kit#9182: **the one path from a round to what a board draws it from**, wherever it is
// drawn. A round (`BoardGather`) is projected onto what its draw reads — the allow-list
// (`run-board-wire-fields.ts`), its errors masked as the board masks a path — as one flat object of
// plain JSON with one name for each thing a person would name: the machine's gauges each by name, the
// usages, the core budget's waits and the usage windows, whether a worker posted and the run it is
// for, the reads' failure, the cue, and the frame's fields (`run-board-wire-frame.ts`). It is
// reassembled into the round `run-board-tick-shown.ts` draws. A terminal does both in its own process
// (`run-board-wire-relay.ts`); a served board's server projects and each browser reassembles. The
// projection holds no clock and no per-viewer setting: the same round projects to the same value for
// every viewer.

const { FRESH_DATA } = run_board_state
const maps = run_board_wire_maps

// A round's cue and the count of the round that decided it, so every receiver sounds it once.
interface WireCue {
	name: CueName
	round: number
}

// The machine's samples, which move every second: the gauges each at the top by its own name.
interface WireFast extends Partial<MachineGauges> {
	usages?: WireUsages | undefined
	budget_waits: ReadonlyArray<BudgetWait>
	quotas?: GatherRead['quotas']
	// Sent whole: the sessions' names and what their agents were asked reach every viewer.
	sessions?: GatherRead['sessions']
}

// The rest: whether the worker posted and drew a frame, the run it is for, the reads' failure, the cue.
interface WireSlow extends Pick<GatherRead, 'read_failed_ms' | 'read_error'> {
	is_posted: boolean
	is_displayed?: boolean | undefined
	run_started_ms?: number | undefined
	starting_ms?: number | undefined
	cue?: WireCue | undefined
}

// A round as it crosses: one flat object, the frame's fields there where a frame was drawn.
type WireRound = WireFast & WireSlow & Partial<WireFrame>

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

function fast_of(round: GatherRead): WireFast {
	const { usages, budget_waits, quotas, sessions } = round
	const gauges = run_board_machine_line.carried(round.gauges)

	return { ...gauges, usages: maps.usages_out(usages), budget_waits, quotas, sessions }
}

function frame_part(round: BoardGather, mask: Mask): Partial<WireRound> {
	const { display } = round

	if (display === undefined) return {}

	return { is_displayed: true, ...run_board_wire_frame.frame_of(display, mask) }
}

function slow_of(round: BoardGather, cue: WireCue | undefined, mask: Mask): Partial<WireRound> {
	const { data } = round
	const failure = {
		read_failed_ms: round.read_failed_ms,
		read_error: masked(round.read_error, mask),
	}

	if (data === undefined) return { is_posted: false, ...failure }

	return {
		is_posted: true,
		run_started_ms: data.run_started_ms,
		starting_ms: data.starting_ms,
		cue,
		...failure,
		...frame_part(round, mask),
	}
}

// The round as it crosses: `cue` is the last cue a round decided, with that round's count.
function project(round: BoardGather, cue: WireCue | undefined, mask: Mask): WireRound {
	return run_board_wire_diff.plain({ ...fast_of(round), ...slow_of(round, cue, mask) }) as WireRound
}

// The gauges at the top, none where not one was read — which the header draws as it draws none.
function gauges_of(wire: WireRound): MachineGauges | undefined {
	const { cpu_percent, memory_percent, swap_mb_per_s, memory_pressure } = wire
	const gauges = { cpu_percent, memory_percent, swap_mb_per_s, memory_pressure }

	return Object.values(gauges).every((gauge) => gauge === undefined) ? undefined : gauges
}

function read_of(wire: WireRound): GatherRead {
	return {
		local: undefined,
		read_ms: undefined,
		idle_since: run_board_fresh_reads.NO_IDLE,
		gauges: gauges_of(wire),
		usages: maps.usages_in(wire.usages),
		budget_waits: wire.budget_waits,
		quotas: wire.quotas,
		sessions: wire.sessions,
		read_failed_ms: wire.read_failed_ms,
		read_error: wire.read_error,
	}
}

function header_of(header: SentHeader, read: GatherRead): DisplayHeader {
	const { usages, budget_waits, quotas, sessions, read_failed_ms, read_error } = read

	return {
		...header,
		now_ms: UNSTAMPED_MS,
		machine: read.gauges,
		usages,
		budget_waits,
		quotas,
		sessions,
		read_failed_ms,
		read_error,
	}
}

function is_framed(wire: WireRound): wire is WireFrame & WireRound {
	return wire.is_displayed === true
}

function display_of(
	wire: WireRound,
	read: GatherRead,
	cue: CueName | undefined,
): BoardDisplay | undefined {
	if (!is_framed(wire)) return undefined
	const shown = run_board_wire_frame.display_in(wire)

	return { ...shown, header: header_of(shown.header, read), cue, carried: NO_CARRIED }
}

// The round `run-board-tick-shown.ts` draws, `cue` sounded on it where its receiver has not yet.
function reassemble(wire: WireRound, cue: CueName | undefined): BoardGather {
	const read = read_of(wire)

	if (!wire.is_posted) return read
	const { run_started_ms, starting_ms } = wire
	const data = { ...FRESH_POST, run_started_ms, starting_ms }

	return { ...read, data, display: display_of(wire, read, cue) }
}

const run_board_wire = { project, reassemble }

export { run_board_wire }
export type { WireCue, WireFast, WireRound, WireSlow }

export { type Mask } from './run-board-wire-frame'
