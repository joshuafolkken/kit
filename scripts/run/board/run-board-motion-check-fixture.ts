import { run_board_control_characters } from './run-board-control-characters'
import { run_board_frame_fixture } from './run-board-frame-fixture'
import { run_board_frame_loop } from './run-board-frame-loop'
import { run_board_theme_host_state } from './theme/host/run-board-theme-host-state'

const { BEL, ESC } = run_board_control_characters

// joshuafolkken/kit#8936: the rules a theme's motion keeps frame by frame, so a stutter fails the gate
// rather than waiting for someone to see it in a recording. A frame is written once, in one synchronized
// block; it writes no more than its changed cells cost, and not more and more for no more cells; and a
// terminal slow to take a frame moves no frame further than one refresh off when it was due.

const { MIN_FRAME_MS } = run_board_frame_loop
const { is_synced_once } = run_board_frame_fixture
// The most UTF-16 units one changed cell may cost: a cursor move, a 24-bit foreground and background
// with their attributes, and a wide character.
const CELL_UNITS = 64
// What a frame costs beyond its cells: its synchronized block's two marks.
const FRAME_UNITS = 16
// Frames in a row that may each write more than the last for no more changed cells: fewer than
// `GROWTH_RUN`, or within `GROWTH_MS` of the first of them — the eight a tick apart that always failed
// still fail, and a ceiling that draws more frames a tick passes what the same motion passed a frame a
// tick.
const GROWTH_RUN = 8
const GROWTH_MS = (GROWTH_RUN - 1) * run_board_theme_host_state.TICK_MS
// joshuafolkken/kit#9069: an OSC 8 link mark, opener or closer. Its length follows its URL, not the
// cells it covers, so it is budgeted as written rather than as part of `CELL_UNITS`.
const LINK_MARK = new RegExp(String.raw`${ESC}\]8;[^${BEL}${ESC}]*(?:${BEL}|${ESC}\\)`, 'gu')

// A frame as the terminal took it: when it was made, its writes, and how many cells they changed.
interface MotionFrame {
	at_ms: number
	writes: ReadonlyArray<string>
	changed: number
}

// A replay checked: what it was (its theme, size and scene), its frames, and when each frame was made
// where writing took no time — when each was due.
interface MotionRun {
	label: string
	frames: ReadonlyArray<MotionFrame>
	due_ms: ReadonlyArray<number>
}

type Rule = 'one-write' | 'cell-budget' | 'growth' | 'cadence'

interface Failure {
	frame: number
	rule: Rule
	detail: string
}

function units_of(frame: MotionFrame): number {
	return frame.writes.reduce((total, write) => total + write.length, 0)
}

// One write a frame, all of it inside one synchronized block.
function write_failures(frame: MotionFrame, index: number): Array<Failure> {
	const count = frame.writes.length

	if (count > 1) return [{ frame: index, rule: 'one-write', detail: `${String(count)} writes` }]
	if (frame.writes.every((write) => is_synced_once(write))) return []

	return [{ frame: index, rule: 'one-write', detail: 'written outside one synchronized block' }]
}

// The units the frame's link marks take.
function link_units_of(frame: MotionFrame): number {
	return frame.writes.reduce(
		(total, write) => total + [...write.matchAll(LINK_MARK)].join('').length,
		0,
	)
}

function budget_failures(frame: MotionFrame, index: number): Array<Failure> {
	const units = units_of(frame)
	const budget = FRAME_UNITS + frame.changed * CELL_UNITS + link_units_of(frame)

	if (units <= budget) return []
	const detail = `${String(units)} units for ${String(frame.changed)} changed cells, over ${String(budget)}`

	return [{ frame: index, rule: 'cell-budget', detail }]
}

// Whether the frame at `index` wrote more than the one before it for no more changed cells.
function is_grown(frames: ReadonlyArray<MotionFrame>, index: number): boolean {
	const before = frames[index - 1]
	const frame = frames[index]

	if (before === undefined || frame === undefined) return false

	return units_of(frame) > units_of(before) && frame.changed <= before.changed
}

// A run of grown frames so far: how many, and when its first was made.
interface GrowthRun {
	count: number
	first_ms: number
}

// The run `before` carried on by a grown frame made at `at_ms`, or begun by it.
function grown_run(before: GrowthRun | undefined, at_ms: number): GrowthRun {
	return { count: (before?.count ?? 0) + 1, first_ms: before?.first_ms ?? at_ms }
}

// Each frame's run of grown frames, up to and including it; none for a frame not grown.
function growth_runs(frames: ReadonlyArray<MotionFrame>): Array<GrowthRun | undefined> {
	const runs: Array<GrowthRun | undefined> = []

	for (const [index, frame] of frames.entries()) {
		runs.push(is_grown(frames, index) ? grown_run(runs.at(-1), frame.at_ms) : undefined)
	}

	return runs
}

// Whether the frame at `index` ends a run of grown frames too long: `GROWTH_RUN` frames, over
// `GROWTH_MS`.
function is_too_long(
	frames: ReadonlyArray<MotionFrame>,
	runs: ReadonlyArray<GrowthRun | undefined>,
	index: number,
): boolean {
	const run = runs[index]
	const at_ms = frames[index]?.at_ms ?? 0

	return run !== undefined && run.count >= GROWTH_RUN && at_ms - run.first_ms >= GROWTH_MS
}

// The frame each run of grown frames grows too long at.
function growth_failures(frames: ReadonlyArray<MotionFrame>): Array<Failure> {
	const runs = growth_runs(frames)
	const detail = `${String(GROWTH_RUN)} frames each writing more for no more changed cells over ${String(GROWTH_MS)} ms`

	return [...frames.keys()]
		.filter((index) => is_too_long(frames, runs, index))
		.filter((index) => !is_too_long(frames, runs, index - 1))
		.map((frame) => ({ frame, rule: 'growth', detail }))
}

// Whether a frame was made at all, when it was due, or within the one refresh after.
function is_on_time(at_ms: number | undefined, due_ms: number | undefined): boolean {
	if (at_ms === undefined || due_ms === undefined) return false

	return at_ms >= due_ms && at_ms < due_ms + MIN_FRAME_MS
}

function time_text(ms: number | undefined): string {
	return ms === undefined ? 'none' : `${String(ms)} ms`
}

// The first frame made off when it was due, or due and never made; the frames after follow from it.
function cadence_failures(
	at_ms: ReadonlyArray<number>,
	due_ms: ReadonlyArray<number>,
): Array<Failure> {
	const indices = Array.from({ length: Math.max(at_ms.length, due_ms.length) }, (_, index) => index)
	const frame = indices.find((index) => !is_on_time(at_ms[index], due_ms[index]))

	if (frame === undefined) return []
	const detail = `made at ${time_text(at_ms[frame])}, due at ${time_text(due_ms[frame])}`

	return [{ frame, rule: 'cadence', detail }]
}

// Every rule `run` breaks: its label, the frame (counted among the frames that wrote), the rule's name
// and what broke it.
function motion_failures(run: MotionRun): Array<string> {
	const frames = run.frames.filter(({ writes }) => writes.length > 0)
	const failures = [
		...frames.flatMap((frame, index) => write_failures(frame, index)),
		...frames.flatMap((frame, index) => budget_failures(frame, index)),
		...growth_failures(frames),
		...cadence_failures(
			frames.map(({ at_ms }) => at_ms),
			run.due_ms,
		),
	]

	return failures.map(
		({ frame, rule, detail }) => `${run.label} frame ${String(frame)}: ${rule} — ${detail}`,
	)
}

const run_board_motion_check_fixture = { CELL_UNITS, GROWTH_MS, GROWTH_RUN, motion_failures }

export { run_board_motion_check_fixture }
export type { MotionFrame, MotionRun }
