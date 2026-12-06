import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Cell, Grid, ThemeLayout, ThemePart, ThemeState } from './run-board-theme-host-types'
import { run_board_theme_skynet_ending_glitch } from './run-board-theme-skynet-ending-glitch'
import { run_board_theme_skynet_ending_times } from './run-board-theme-skynet-ending-times'

// ENDING — T2's shutdown as the film plays it (YouTube cmmbBo8RYoE from 160.27 s;
// https://youtu.be/cmmbBo8RYoE?t=160), on the film's own time table
// (`run-board-theme-skynet-ending-times.ts`), frame by film frame: the HUD over the board under the
// red vision, rolling, hatched and clean (`run-board-theme-skynet-ending-glitch.ts`); the picture
// collapsing, its top edge first, to a red line at 0.56 of the height; the line drawing in, its right
// end first, to a blue-white dot; the dot shrinking and fading; black. In cells: the band's px steps
// are rows, the line one half-block row, the dot's shrink under a cell a glyph step in its colours.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a look is its numbers: colours and shares */

const { bg, fg } = run_board_theme_host_grid
const { CLOCK_GRAIN_MS, TICK_MS } = run_board_theme_host_state
const { BLACK, draw_glitch } = run_board_theme_skynet_ending_glitch
const { COLLAPSE, DOT_FADE, DOT_FADE_FROM, DOT_WIDTH, FRAME_MS, LINE_STEPS, PLACE, RIGHT_FIRST } =
	run_board_theme_skynet_ending_times
const { SHOT, THIN_BAND, frame_start } = run_board_theme_skynet_ending_times

// The line's red core and its dark fringe (read #BE2431, fringe #410000); the thin band's red and its
// text's dark red; the dot's core and glow (read #99DEFF, glow #185085).
const RGB = {
	core: [190, 36, 49],
	fringe: [65, 0, 0],
	band: [170, 62, 48],
	band_text: [100, 10, 10],
	dot: [153, 222, 255],
	glow: [24, 80, 133],
} as const
const HALF = 0.5

function rgb_of(color: ReadonlyArray<number>, level = 1): string {
	return color.map((value) => String(Math.round(value * level))).join(';')
}

function black_rows(grid: Grid, layout: ThemeLayout): void {
	for (let y = 0; y < layout.h; y++) grid[y] = Array.from({ length: layout.w }, () => BLACK)
}

// The band of a collapse step: the board squeezed into its rows, black above and below; thin, its
// text dark red on red.
function collapse(grid: Grid, layout: ThemeLayout, step: number): void {
	const [top, bottom] = COLLAPSE[Math.min(step, COLLAPSE.length - 1)] ?? [0, 1]
	const from = Math.round(top * layout.h)
	const rows = Math.max(1, Math.round(bottom * layout.h) - from)
	const board = [...grid]
	const thin = `${fg(rgb_of(RGB.band_text))}${bg(rgb_of(RGB.band))}`
	const is_thin = bottom - top <= THIN_BAND

	black_rows(grid, layout)

	for (let index = 0; index < rows; index++) {
		const row = board[Math.floor((index * layout.h) / rows)] ?? []

		grid[from + index] = is_thin ? row.map(([ch]): Cell => [ch, thin]) : row
	}
}

// The line's row and the half of it the line lies in.
function line_place(layout: ThemeLayout): { y: number; glyph: string } {
	const at = PLACE.row * layout.h
	const y = Math.min(layout.h - 1, Math.floor(at))

	return { y, glyph: at - y < HALF ? '▀' : '▄' }
}

// The line's ends as shares of the width at `ms`: whole, then the right end alone, then both to the dot.
function line_ends(ms: number): readonly [number, number] {
	if (ms < SHOT.shrink) return [0, 1]

	if (ms < SHOT.both_close) {
		return [0, 1 - ((1 - RIGHT_FIRST) * (ms - SHOT.shrink)) / (SHOT.both_close - SHOT.shrink)]
	}

	const share = Math.min(1, (ms - SHOT.both_close) / (SHOT.dot - SHOT.both_close))

	return [PLACE.dot * share, RIGHT_FIRST + (PLACE.dot - RIGHT_FIRST) * share]
}

function draw_line(grid: Grid, layout: ThemeLayout, ms: number): void {
	const level = LINE_STEPS[Math.round(ms / FRAME_MS) % LINE_STEPS.length] ?? 1
	const style = `${fg(rgb_of(RGB.core, level))}${bg(rgb_of(RGB.fringe))}`
	const [left, right] = line_ends(ms)
	const from = Math.floor(left * layout.w)
	const to = Math.max(from + 1, Math.ceil(right * layout.w))
	const { y, glyph } = line_place(layout)

	black_rows(grid, layout)
	const row = grid[y] ?? []

	for (let x = from; x < Math.min(to, layout.w); x++) row[x] = [glyph, style]
}

// A value read off `table` at `at` by straight lines between its points.
function along(table: ReadonlyArray<readonly [number, number]>, at: number): number {
	const index = Math.max(
		0,
		table.findLastIndex(([point]) => point <= at),
	)
	const [x0, y0] = table[index] ?? [0, 0]
	const [x1, y1] = table[Math.min(index + 1, table.length - 1)] ?? [0, 0]
	const share = x1 > x0 ? Math.min(1, (at - x0) / (x1 - x0)) : 0

	return y0 + (y1 - y0) * share
}

// The dot's glyph and cells by its width in cells: whole blocks, then smaller glyphs.
function dot_glyph(cells: number): { glyph: string; count: number } {
	if (cells >= 1.5) return { glyph: '█', count: 2 }
	if (cells >= 1) return { glyph: '█', count: 1 }
	if (cells >= HALF) return { glyph: '●', count: 1 }

	return { glyph: cells > 0.2 ? '•' : '·', count: 1 }
}

// The dot's brightness `since` it formed: held, then the film's frames of fading.
function dot_level(since: number): number {
	if (since < DOT_FADE_FROM) return 1

	return DOT_FADE[Math.floor((since - DOT_FADE_FROM) / FRAME_MS)] ?? 0
}

// The dot's cells, a glow cell either side.
function dot_cells(cells: number, level: number): Array<Cell> {
	const { glyph, count } = dot_glyph(cells)
	const glow: Cell = [' ', bg(rgb_of(RGB.glow, level))]
	const lit: Cell = [glyph, `${fg(rgb_of(RGB.dot, level))}${bg(rgb_of(RGB.glow, level))}`]

	return [glow, ...Array.from({ length: count }, () => lit), glow]
}

function draw_dot(grid: Grid, layout: ThemeLayout, since: number): void {
	const level = dot_level(since)
	const cells = dot_cells(along(DOT_WIDTH, since) * layout.w, level)
	const from = Math.round(PLACE.dot * layout.w) - Math.floor(cells.length / 2)

	black_rows(grid, layout)
	const row = grid[line_place(layout).y]

	if (row && level > 0) row.splice(from, cells.length, ...cells)
}

type Act = (grid: Grid, layout: ThemeLayout, shown: number) => void

// Each act until its end, drawn at the film frame starting `shown`.
const ACTS: ReadonlyArray<{ to: number; draw: Act }> = [
	{ to: SHOT.collapse, draw: draw_glitch },
	{
		to: SHOT.line,
		draw: (grid, layout, shown) => {
			collapse(grid, layout, Math.floor((shown - SHOT.collapse) / FRAME_MS))
		},
	},
	{ to: SHOT.dot, draw: draw_line },
	{
		to: SHOT.black,
		draw: (grid, layout, shown) => {
			draw_dot(grid, layout, shown - SHOT.dot)
		},
	},
]

// The film frame shown at `ms`, drawn over the board in `grid`; black after the dot.
function draw_at(grid: Grid, layout: ThemeLayout, ms: number): void {
	const shown = frame_start(ms)
	const act = ACTS.find(({ to }) => shown < to)

	if (act) act.draw(grid, layout, shown)
	else black_rows(grid, layout)
}

function ending_ms(tick: number, state: ThemeState): number {
	return (tick + state.time - state.tick) * TICK_MS + CLOCK_GRAIN_MS
}

function skynet_ending(layout: ThemeLayout): ThemePart {
	return {
		ticks: Math.ceil(SHOT.end / TICK_MS),
		note: 'the vision shuts down: the HUD rolls and hatches, the picture collapses top first to a red line, the line draws in to a blue-white dot, the dot shrinks and fades',
		draw: (grid, tick, state) => {
			draw_at(grid, layout, ending_ms(tick, state))
		},
		// Every change falls on a film frame; nothing changes once it is black.
		next_change: (state) => {
			const ms = ending_ms(state.tick, state)

			return ms < SHOT.black ? (frame_start(ms) + FRAME_MS) / TICK_MS : Infinity
		},
	}
}

const run_board_theme_skynet_ending = { draw_at, skynet_ending }

export { run_board_theme_skynet_ending }
