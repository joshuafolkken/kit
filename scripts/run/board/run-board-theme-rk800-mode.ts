import type { ThemeDraw } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Cell, Channel } from './run-board-theme-host-types'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'

// The rk800 theme's scan mode, as a ROW enters and leaves it: the board is the room, the new lane's
// row the character. Source: video GHgSKxaCq1Q (Public Enemy) — entries 399.40 s and 532.30 s,
// exit 405.00 s; the same order in video JASyd9kQqnM (The Hostage), 138.63 s and 142.7 s.
//
// Entry, in board ticks from the first changed frame: nothing drawn for the camera's whip (ticks 0
// to 2); at tick 3 a rectangle about a third of the width at the centre — the character stands
// there, seen from behind — turns steel grey, and rectangles switch outward from it, each a
// translucent pane of pale cyan-white over the room as it switches, then settled;
// the glow covers 53, 37, 21 and 5 hundredths of the frame at ticks 3 to 6, the far edge last; done
// at tick 7. Held: no grid, no scan lines, no grain, no pulse. What stands for a clue — the new
// lane's row — keeps its colour. Exit: colour returns block by block from the far side to the near
// over ten ticks behind a bright cyan band.
//
// Chosen, the source not giving them: the count of blocks a board has (the frames show rectangles
// a sixth to a third of the width, a quarter to a half of the height), the unswitched share at
// ticks 4 and 5, and the band's colour — the theme's cyan.

const { restyle } = run_board_theme_host_grid
const { RGB, STAMP } = run_board_theme_rk800_data
const { ink, mix, on } = run_board_theme_rk800_parts
const PAIR = 2

const BLOCKS = { cols: 6, rows: 4, row_weight: 1.5, far_bias: 0.01 }

// A block's rank from the character (0) to the far edge (1): the tick it starts to glow and the tick
// it has settled, by the rank its share of the frame ends at.
interface Step {
	upto: number
	tick: number
}

const GLOW_FROM: ReadonlyArray<Step> = [
	{ upto: 0.63, tick: 3 },
	{ upto: 0.9, tick: 4 },
	{ upto: 0.95, tick: 5 },
	{ upto: 1, tick: 6 },
]
const SETTLED_AT: ReadonlyArray<Step> = [
	{ upto: 0.1, tick: 3 },
	{ upto: 0.53, tick: 4 },
	{ upto: 0.74, tick: 5 },
	{ upto: 0.95, tick: 6 },
	{ upto: 1, tick: 7 },
]
// Measured from pixels: the flash's glow — its average and its brightest — on a switching block.
const GLOW = { ground: '171;192;205', top: '207;226;247' }
// The exit: its ticks before the ROW's end, and the ticks colour takes to cross the board.
const EXIT = { ticks: 13, cross: 10 }
// The reconstruction view comes in where the objective panel does (532.30 s): from tick `from`,
// legible by `clear`, sliding in from the right until `settled`. Chosen: how far it slides.
const VIEW = { from: 9, clear: 13, settled: 20, slide: 6 }

type Phase = 'plain' | 'glow' | 'settled' | 'band'

// The scan mode at a tick: each block's rank, the ROW's age, and the exit's age — under 0 until it
// starts.
interface Mode {
	ranks: ReadonlyArray<number>
	w: number
	h: number
	age: number
	leaving: number
}

function tick_by(table: ReadonlyArray<Step>, rank: number): number {
	return (table.find(({ upto }) => rank < upto) ?? table.at(-1))?.tick ?? 0
}

// A block's distance from the character's block; among the farthest the top right is last.
function distance(index: number, center: number): number {
	const [col, row] = [index % BLOCKS.cols, Math.floor(index / BLOCKS.cols)]
	const [to_col, to_row] = [center % BLOCKS.cols, Math.floor(center / BLOCKS.cols)]

	return (
		Math.hypot(col - to_col, (row - to_row) * BLOCKS.row_weight) + BLOCKS.far_bias * (col - row)
	)
}

function block_at(mode: Pick<Mode, 'w' | 'h'>, x: number, y: number): number {
	const col = Math.min(BLOCKS.cols - 1, Math.floor((x * BLOCKS.cols) / Math.max(1, mode.w)))
	const row = Math.min(BLOCKS.rows - 1, Math.floor((y * BLOCKS.rows) / Math.max(1, mode.h)))

	return row * BLOCKS.cols + col
}

// Every block's rank, outward from the block holding `center`.
function ranks_of(center: number): Array<number> {
	const count = BLOCKS.cols * BLOCKS.rows
	const order = Array.from({ length: count }, (_, index) => index).toSorted(
		(first, second) => distance(first, center) - distance(second, center),
	)
	const ranks = Array.from({ length: count }, () => 0)

	for (const [place, index] of order.entries()) ranks[index] = place / count

	return ranks
}

// How long before its end a ROW leaves the mode: the exit's ticks counted back from the tail's end.
function leaving_of(row: Channel): number {
	return row.is_typing ? -1 : row.cooled - (STAMP.tail - EXIT.ticks)
}

function mode_of(draw: ThemeDraw): Mode {
	const { api, s, tick } = draw
	const { w, h } = api.layout
	const center = block_at({ w, h }, Math.floor(w / PAIR), Math.floor(h / PAIR))

	return { ranks: ranks_of(center), w, h, age: tick - s.row.start, leaving: leaving_of(s.row) }
}

// The far side returns first: the band reaches a block of `rank` at this tick of the exit.
function band_tick(rank: number): number {
	return Math.round((1 - rank) * EXIT.cross)
}

function leaving_phase(rank: number, leaving: number): Phase {
	if (leaving === band_tick(rank)) return 'band'

	return leaving < band_tick(rank) ? 'settled' : 'plain'
}

function entering_phase(rank: number, age: number): Phase {
	if (age < tick_by(GLOW_FROM, rank)) return 'plain'

	return age < tick_by(SETTLED_AT, rank) ? 'glow' : 'settled'
}

function phase_at(mode: Mode, x: number, y: number): Phase {
	const rank = mode.ranks[block_at(mode, x, y)] ?? 0

	return mode.leaving >= 0 ? leaving_phase(rank, mode.leaving) : entering_phase(rank, mode.age)
}

// A switching block is a translucent pane over the board's own cells, never a painted block: the
// ground mixed a little toward the glow, the text further, so the text is the brightest thing in
// it. Blocks differ in strength, as the frames' rectangles do (near white, pale cyan, mid blue).
// Chosen until measured: the strengths and the ground's share of one.
const STRENGTH = { high: 1, mid: 0.7, low: 0.45 }
const PANE = { strengths: Object.values(STRENGTH), ground: 0.3 }

// The pane's style on block `index`: the glow at the block's own strength.
function pane_style(index: number): string {
	const strength = PANE.strengths[index % PANE.strengths.length] ?? 1

	return on(mix(RGB.text, GLOW.top, strength), mix(RGB.night, GLOW.ground, strength * PANE.ground))
}

function styled(cell: Cell, phase: Phase, index: number): string {
	if (phase === 'plain') return cell[1]

	return phase === 'settled' ? ink(RGB.deep) : pane_style(index)
}

// The board in scan mode: every cell but the new lane's row takes its block's look.
function scan_mode(draw: ThemeDraw, mode: Mode): void {
	const kept = draw.s.row.span.y

	restyle(
		draw.grid,
		(_, __, y) => y !== kept,
		(x, y, cell) => styled(cell, phase_at(mode, x, y), block_at(mode, x, y)),
	)
}

// Whether the reconstruction has closed: the exit has begun.
function is_leaving(mode: Mode): boolean {
	return mode.leaving >= 0
}

const run_board_theme_rk800_mode = {
	EXIT,
	GLOW,
	VIEW,
	block_at,
	is_leaving,
	mode_of,
	phase_at,
	ranks_of,
	scan_mode,
}

export { run_board_theme_rk800_mode }
export type { Mode, Phase }
