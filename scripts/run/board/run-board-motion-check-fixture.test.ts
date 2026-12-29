import { describe, expect, it } from 'vitest'
import { run_board_control_characters } from './run-board-control-characters'
import { run_board_frame_pace } from './run-board-frame-pace'
import { run_board_motion_check_fixture, type MotionFrame } from './run-board-motion-check-fixture'
import { run_board_theme_host_state } from './theme/host/run-board-theme-host-state'

const { BEL, CSI, ESC } = run_board_control_characters

const { CELL_UNITS, GROWTH_MS, GROWTH_RUN, motion_failures } = run_board_motion_check_fixture
const SYNC_START = `${CSI}?2026h`
const SYNC_END = `${CSI}?2026l`
const FRAME_MS = 80
// Past the one refresh a frame may be made after it was due, whatever the board's ceiling.
const LATE_MS = run_board_frame_pace.MIN_FRAME_MS + 1
const LABEL = 'wopr 80x24 idle'
const DUE_MS = [0, FRAME_MS, FRAME_MS * 2]

function synced(body: string): string {
	return `${SYNC_START}${body}${SYNC_END}`
}

// A frame at `at_ms` writing `body` in one synchronized block, changing `changed` cells.
function frame_of(at_ms: number, body = 'x', changed = 1): MotionFrame {
	return { at_ms, writes: [synced(body)], changed }
}

function frames_at(at_ms: ReadonlyArray<number>): Array<MotionFrame> {
	return at_ms.map((at) => frame_of(at))
}

describe('run_board_motion_check.motion_failures — one write a frame', () => {
	it('passes frames each written once in one synchronized block', () => {
		expect(
			motion_failures({ label: LABEL, frames: frames_at(DUE_MS), due_ms: DUE_MS }),
		).toStrictEqual([])
	})

	it('fails a frame written twice, naming its label, frame and rule', () => {
		const frames = frames_at(DUE_MS)

		frames[1] = { at_ms: FRAME_MS, writes: [synced('x'), synced('y')], changed: 2 }

		expect(motion_failures({ label: LABEL, frames, due_ms: DUE_MS })).toStrictEqual([
			`${LABEL} frame 1: one-write — 2 writes`,
		])
	})

	it('fails a frame written outside its synchronized block', () => {
		const frames = frames_at(DUE_MS)

		frames[2] = { at_ms: FRAME_MS * 2, writes: [`${synced('x')}y`], changed: 1 }

		expect(motion_failures({ label: LABEL, frames, due_ms: DUE_MS })).toStrictEqual([
			`${LABEL} frame 2: one-write — written outside one synchronized block`,
		])
	})
})

describe('run_board_motion_check.motion_failures — the cell budget', () => {
	it('passes a frame writing its changed cells at the most a cell may cost', () => {
		const frames = [frame_of(0, 'x'.repeat(CELL_UNITS * 2), 2)]

		expect(motion_failures({ label: LABEL, frames, due_ms: [0] })).toStrictEqual([])
	})

	it('fails a frame rewriting every cell for a few changed ones', () => {
		const frames = [frame_of(0, 'x'.repeat(CELL_UNITS * 10), 2)]

		expect(motion_failures({ label: LABEL, frames, due_ms: [0] })).toStrictEqual([
			`${LABEL} frame 0: cell-budget — 656 units for 2 changed cells, over 144`,
		])
	})

	it('budgets a link mark as written, however long its URL', () => {
		const url = `https://example.com/${'a'.repeat(CELL_UNITS)}`
		const linked = `${ESC}]8;id=josh-run-board;${url}${ESC}\\${'x'.repeat(CELL_UNITS * 2)}${ESC}]8;;${BEL}`
		const frames = [frame_of(0, linked, 2)]

		expect(motion_failures({ label: LABEL, frames, due_ms: [0] })).toStrictEqual([])
	})

	it('still fails cells over budget beside a link mark', () => {
		const linked = `${ESC}]8;;https://example.com${BEL}${'x'.repeat(CELL_UNITS * 2 + 1)}`
		const frames = [frame_of(0, linked, 2)]

		expect(motion_failures({ label: LABEL, frames, due_ms: [0] })).toHaveLength(1)
	})
})

// `count` frames `every_ms` apart, each writing one unit more than the last for the same one changed
// cell.
function growing(count: number, every_ms: number): Array<MotionFrame> {
	return Array.from({ length: count }, (_, index) =>
		frame_of(index * every_ms, 'x'.repeat(index + 1), 1),
	)
}

function due_of(frames: ReadonlyArray<MotionFrame>): Array<number> {
	return frames.map(({ at_ms }) => at_ms)
}

const { TICK_MS } = run_board_theme_host_state
// Frames between ticks, as a high ceiling draws them, whole milliseconds apart.
const SMOOTH_MS = 10
// Long apart: a frame where little changes, seconds between.
const SPARSE_MS = 500
const GROWN_DETAIL = `growth — ${String(GROWTH_RUN)} frames each writing more for no more changed cells over ${String(GROWTH_MS)} ms`

function failures_of(frames: ReadonlyArray<MotionFrame>): Array<string> {
	return motion_failures({ label: LABEL, frames, due_ms: due_of(frames) })
}

describe('run_board_motion_check.motion_failures — growth', () => {
	it('passes, a frame a tick, one growing frame fewer than the run', () => {
		expect(failures_of(growing(GROWTH_RUN, TICK_MS))).toStrictEqual([])
	})

	it('fails, a frame a tick, the frame a run of growing frames reaches its length at', () => {
		expect(failures_of(growing(GROWTH_RUN + 1, TICK_MS))).toStrictEqual([
			`${LABEL} frame 8: ${GROWN_DETAIL}`,
		])
	})

	it('passes, frames between ticks, growth shorter than the time allowed', () => {
		expect(failures_of(growing(GROWTH_MS / SMOOTH_MS, SMOOTH_MS))).toStrictEqual([])
	})

	it('fails, frames between ticks, the frame growth lasts the time allowed at, once', () => {
		const frames = growing(GROWTH_MS / SMOOTH_MS + GROWTH_RUN, SMOOTH_MS)

		expect(failures_of(frames)).toStrictEqual([
			`${LABEL} frame ${String(GROWTH_MS / SMOOTH_MS + 1)}: ${GROWN_DETAIL}`,
		])
	})

	it('passes frames long apart growing for fewer than the run, however long they take', () => {
		expect(failures_of(growing(GROWTH_RUN, SPARSE_MS))).toStrictEqual([])
	})
})

describe('run_board_motion_check.motion_failures — cadence', () => {
	it('passes frames made within one refresh after they were due', () => {
		const frames = frames_at([0, FRAME_MS + 1, FRAME_MS * 2 + 1])

		expect(motion_failures({ label: LABEL, frames, due_ms: DUE_MS })).toStrictEqual([])
	})

	it('fails the first frame a slow terminal made late', () => {
		const frames = frames_at([0, FRAME_MS + LATE_MS, FRAME_MS * 2 + LATE_MS])

		expect(motion_failures({ label: LABEL, frames, due_ms: DUE_MS })).toStrictEqual([
			`${LABEL} frame 1: cadence — made at ${String(FRAME_MS + LATE_MS)} ms, due at 80 ms`,
		])
	})

	it('fails a frame that was due and never made', () => {
		const frames = frames_at([0, FRAME_MS])

		expect(motion_failures({ label: LABEL, frames, due_ms: DUE_MS })).toStrictEqual([
			`${LABEL} frame 2: cadence — made at none, due at 160 ms`,
		])
	})

	it('counts only the frames that wrote', () => {
		const frames = [frame_of(0), { at_ms: 1, writes: [], changed: 0 }, frame_of(FRAME_MS)]

		expect(motion_failures({ label: LABEL, frames, due_ms: [0, FRAME_MS] })).toStrictEqual([])
	})
})
