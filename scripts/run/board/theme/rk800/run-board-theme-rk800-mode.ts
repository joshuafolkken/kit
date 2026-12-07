import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Cell, Channel } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'

// The rk800 theme's scan mode, as a ROW enters and leaves it: the board is the room, seen from
// where the character stands — the block at the bottom centre is at their feet. Source: video
// GHgSKxaCq1Q (Public Enemy), measured frame by frame — entries 399.398 s, 532.329 s (the one
// built), 553.131 s and 449.83 s; exits 405.031 s and 536.046 s (the one built).
//
// Entry. Screen-aligned rectangles with hard edges and uneven sizes: five columns with borders at
// 0.10, 0.26, 0.61 and 0.81 of the width, three rows with borders at 0.29 and 0.64 of the height;
// they never split, the grey grows by taking whole neighbours. In board ticks from the whip's start:
// - tick 2: the bottom centre — the middle column's two lower rows — goes to the settled grey first,
//   without flashing;
// - tick 3: everything round it flashes at once, panes of near white, pale cyan and mid blue; the
//   left column a tick later, the right column later still, the top right last;
// - the grey spreads from the centre outward: the columns beside it by tick 4, the rows over it and
//   the left column by tick 5, the right column by tick 6, the top right corner at tick 7.
// `LEVELS` gives every block its level at ticks 2 to 6, laid out so each level's share of the frame
// follows the measured one (white / pale / mid / grey / room, in hundredths: 0 / 2 / 1 / 25 / 72 at
// tick 2; 30 / 36 / 6 / 18 / 10, then 10 / 28 / 16 / 44 / 2, 0 / 7 / 10 / 82 / 2 and 0 / 1 / 1 /
// 94 / 3 after it).
// A pane is translucent: the board's own cells with their ground mixed a little toward the level's
// colour and their text further, so the text stays the brightest thing in it. What stands for a
// clue — the new lane's row — keeps its colour.
//
// Exit, the entry reversed: colour returns from the outside inward through a bright front of pale
// white-cyan — the left edge at tick 2, the right edge at tick 4, the bottom centre last at tick 6.
// Left out: the white particles scattering off the front — single cells do not read as particles.
//
// Chosen: which block takes which flash level, the ground's share of a pane, and the exit's tick
// for the blocks between the measured three.

const { restyle } = run_board_theme_host_grid
const { RGB, STAMP } = run_board_theme_rk800_data
const { ink, mix, on } = run_board_theme_rk800_parts

// The blocks' right and lower borders, as shares of the board.
const COLUMN_ENDS = { left: 0.1, inner_left: 0.26, centre: 0.61, inner_right: 0.81, right: 1 }
const ROW_ENDS = { top: 0.29, middle: 0.64, bottom: 1 }
const BORDERS = { x: Object.values(COLUMN_ENDS), y: Object.values(ROW_ENDS) }
const COLS = BORDERS.x.length

// What a block shows: the room, a flash's pane — white, pale or mid — or the settled grey.
type Level = 'r' | 'w' | 'p' | 'm' | 'g'

// Every block's level at ticks 2 to 6 of the entry, row by row from the top left: the room before,
// grey after.
// cspell:disable -- one letter per block, a level each.
const LEVELS = [
	'rrrmg',
	'rpmgg',
	'rwwgg',
	'rppmg',
	'rmmmm',
	'rrmgg',
	'rwggg',
	'ggggg',
	'rwggg',
	'rpppg',
	'rrmgg',
	'rwggg',
	'ggggg',
	'rppgg',
	'rpppg',
]
// cspell:enable
const ENTRY = { from: 2, done: 7 }
// The tick of the exit the bright front stands on each block; the room's colour is back after it.
const FRONT_AT = ['23454', '23654', '23654'].flatMap((row) => Array.from(row, Number))
// Measured from pixels: a flash's levels, and the settled grey of the room's light parts.
const TONE: Record<Exclude<Level, 'r' | 'g'>, string> = {
	w: '184;197;206',
	p: '165;199;209',
	m: '101;118;162',
}
const SETTLED = '114;126;146'
// A pane's text is its level's colour lifted toward white; its ground the level's at `ground`.
const PANE = { ground: 0.3, lift: 0.5 }
// The exit: its ticks before the ROW's end — its boom's length — and the tick it is over.
const EXIT = { ticks: 9, done: 7 }
// The reconstruction view and the objective's menu come in once the mosaic has settled: from tick
// `from`, legible by `clear`, in place (video GHgSKxaCq1Q, 399.398 s: the menu's frame at 473
// thousandths of a second).
const VIEW = { from: 9, clear: 13 }

// The scan mode at a tick: the board's size, the ROW's age, and the exit's age — under 0 until it
// starts.
interface Mode {
	w: number
	h: number
	age: number
	leaving: number
}

function band_of(borders: ReadonlyArray<number>, share: number): number {
	const found = borders.findIndex((border) => share < border)

	return found === -1 ? borders.length - 1 : found
}

function block_at(mode: Pick<Mode, 'w' | 'h'>, x: number, y: number): number {
	const col = band_of(BORDERS.x, x / Math.max(1, mode.w))
	const row = band_of(BORDERS.y, y / Math.max(1, mode.h))

	return row * COLS + col
}

// The ticks the reconstruction view stands once the lane has typed: the tail short of the exit.
const VIEW_STAY = STAMP.tail - EXIT.ticks

// How long before its end a ROW leaves the mode: the exit's ticks counted back from the tail's end.
function leaving_of(row: Channel): number {
	return row.is_typing ? -1 : row.cooled - VIEW_STAY
}

function mode_of(draw: ThemeDraw): Mode {
	const { api, s } = draw
	const { w, h } = api.layout

	return { w, h, age: s.row.age, leaving: leaving_of(s.row) }
}

function entering_level(block: number, age: number): Level {
	if (age < ENTRY.from) return 'r'
	if (age >= ENTRY.done) return 'g'

	return (LEVELS[block]?.[age - ENTRY.from] ?? 'g') as Level
}

// The exit: grey until the front reaches the block, the front's white pane on its tick, then the room.
function leaving_level(block: number, leaving: number): Level {
	const at = FRONT_AT[block] ?? EXIT.done

	if (leaving === at) return 'w'

	return leaving < at ? 'g' : 'r'
}

function level_at(mode: Mode, x: number, y: number): Level {
	const block = block_at(mode, x, y)

	return mode.leaving >= 0 ? leaving_level(block, mode.leaving) : entering_level(block, mode.age)
}

// A flash's pane over the board's own cells, never a painted block.
function pane_style(tone: string): string {
	return on(mix(tone, RGB.white, PANE.lift), mix(RGB.night, tone, PANE.ground))
}

function styled(cell: Cell, level: Level): string {
	if (level === 'r') return cell[1]

	return level === 'g' ? ink(SETTLED) : pane_style(TONE[level])
}

// The board in scan mode: every cell but the new lane's row takes its block's look.
function scan_mode(draw: ThemeDraw, mode: Mode): void {
	const kept = draw.s.row.span.y

	restyle(
		draw.grid,
		(_, __, y) => y !== kept,
		(x, y, cell) => styled(cell, level_at(mode, x, y)),
	)
}

// Whether the reconstruction has closed: the exit has begun.
function is_leaving(mode: Mode): boolean {
	return mode.leaving >= 0
}

const run_board_theme_rk800_mode = {
	BORDERS,
	EXIT,
	SETTLED,
	TONE,
	VIEW,
	VIEW_STAY,
	block_at,
	is_leaving,
	level_at,
	mode_of,
	pane_style,
	scan_mode,
}

export { run_board_theme_rk800_mode }
export type { Level, Mode }
