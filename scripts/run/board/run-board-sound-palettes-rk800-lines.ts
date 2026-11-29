import { run_board_sound_score } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import type { Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_theme_rk800_notice } from './run-board-theme-rk800-notice'

// Held lines of the wall scene laid under the rk800 board's NOTICE: a line is one sine at its
// measured pitch, its level following the dB measured at moments of the source (video v9C24l-zNEs,
// seconds), straight between them — its first level held before them, its last after. A level is
// the line's dB under the scene's loudest, the shatter (-17 dB), as the wall's other sounds are
// (`run-board-sound-palettes-rk800-wall.ts`).
//
// The scene runs 20.6 s to its shatter and the board four: a source moment is placed by the wall's
// own events (`run-board-theme-rk800-notice.ts` → `ACTS`), straight between two of them, so a line
// stands against the wall's sounds as it does in the scene and the time between them is compressed
// as theirs is. After the shatter the board runs at the scene's own pace.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { loudest } = run_board_sound_score
const { SAMPLE_RATE, silence } = run_board_sound_shape
const { TICK_MS, PEAK_TICKS } = run_board_theme_host_state
const { ACTS } = run_board_theme_rk800_notice

// A measured moment of a line: the source's second and the line's level there.
type Point = readonly [second: number, decibels: number]

interface Line {
	hz: number
	points: ReadonlyArray<Point>
}

// A line not sounding at a moment.
const OFF = -200
const SHATTER_DB = -17
const SHATTER_AT = 218.12
const MS_PER_SECOND = 1000
// The board cuts the scene off as its NOTICE ends, where the original's music simply carries on.
// Chosen, not measured: every line eases to silence over the NOTICE's last half second — the
// lines are all of the track that reaches its end, so the whole mix does — starting after the
// root's struck note has peaked (223.5 s) and long enough that the note is not heard to stop.
const FADE_MS = 500
const HALF = 0.5

// How much of a line sounds `left_ms` before the NOTICE's end: whole until the fade, then eased
// down, level where the fade starts and where it ends.
function fade_at(left_ms: number): number {
	const share = Math.min(1, left_ms / FADE_MS)

	return HALF - HALF * Math.cos(Math.PI * share)
}

// The wall's events: the source's second and the NOTICE's tick.
const ANCHORS: ReadonlyArray<readonly [second: number, tick: number]> = [
	[197.5, 0],
	[202.67, ACTS.wall],
	[207.85, ACTS.stutter],
	[209.07, ACTS.crash_one],
	[212.54, ACTS.lead],
	[212.92, ACTS.crash_two],
	[217.06, ACTS.cracks],
	[SHATTER_AT, PEAK_TICKS],
]

// The NOTICE's moment a source second falls on.
function board_ms(second: number): number {
	const next = ANCHORS.findIndex(([at]) => at >= second)

	if (next === -1) return PEAK_TICKS * TICK_MS + (second - SHATTER_AT) * MS_PER_SECOND
	const [to_second, to_tick] = ANCHORS[next] ?? [0, 0]
	const [from_second, from_tick] = ANCHORS[next - 1] ?? [to_second, to_tick]
	const share = (second - from_second) / (to_second - from_second || 1)

	return (from_tick + (to_tick - from_tick) * share) * TICK_MS
}

function amplitude(decibels: number): number {
	return decibels === OFF ? 0 : 10 ** ((decibels - SHATTER_DB) / 20)
}

type Mark = readonly [at_ms: number, gain: number]

// A line's marks on the NOTICE's time line, its first level held before them and its last after.
function marks_of(line: Line): Array<Mark> {
	const marks = line.points.map(
		([second, decibels]) => [board_ms(second), amplitude(decibels)] as const,
	)

	return [[-1, marks[0]?.[1] ?? 0], ...marks, [Infinity, marks.at(-1)?.[1] ?? 0]]
}

// A line's gain at `at_ms`: straight between the two marks around it.
function gain_at(marks: ReadonlyArray<Mark>, at_ms: number): number {
	const next = marks.findIndex(([at]) => at >= at_ms)
	const [to_at, to_gain] = marks[next] ?? [0, 0]
	const [from_at, from_gain] = marks[next - 1] ?? [0, 0]

	return from_gain + ((to_gain - from_gain) * (at_ms - from_at)) / (to_at - from_at || 1)
}

function line_samples(line: Line, ms: number): Array<number> {
	const marks = marks_of(line)
	const turn = (2 * Math.PI * line.hz) / SAMPLE_RATE

	return silence(ms).map((_, index) => {
		const at_ms = (index * MS_PER_SECOND) / SAMPLE_RATE

		return Math.sin(turn * index) * gain_at(marks, at_ms) * fade_at(ms - at_ms)
	})
}

// The lines together for `ms`, the shatter's loudest at `full`.
function mixed(lines: ReadonlyArray<Line>, ms: number, full: number): Array<number> {
	const out = silence(ms)

	for (const line of lines) {
		for (const [index, value] of line_samples(line, ms).entries()) {
			out[index] = (out[index] ?? 0) + value * full
		}
	}

	return out
}

// The lines as one sound `ms` long from the NOTICE's start, each at its measured level beside the
// shatter at `full`. It is computed when first played: its peak is its own loudest sample, so the
// score lays it as it is.
function held(lines: ReadonlyArray<Line>, ms: number, full: number): Sound {
	const cache: { samples?: Array<number> } = {}

	function samples(): Array<number> {
		cache.samples ??= mixed(lines, ms, full)

		return cache.samples
	}

	return {
		get peak(): number {
			return loudest(samples())
		},
		layers: [[{ samples }]],
	}
}

const run_board_sound_palettes_rk800_lines = { OFF, board_ms, held }

export { run_board_sound_palettes_rk800_lines }
export type { Line }
