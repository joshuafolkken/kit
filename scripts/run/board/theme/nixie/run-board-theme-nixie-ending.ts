import { run_board_theme_host_fonts } from '#scripts/run/board/theme/host/run-board-theme-host-fonts'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import type {
	Cell,
	ThemeApi,
	ThemePart,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_nixie_data, type NixiePart } from './run-board-theme-nixie-data'
import { run_board_theme_nixie_meter } from './run-board-theme-nixie-meter'
import { run_board_theme_nixie_opening } from './run-board-theme-nixie-opening'

// STEINS;GATE's ending (joshuafolkken/kit#8917), ported from the confirmed theme demo: a world line
// shift takes the board away. The screen flashes twice, rows tear, the board breaks up into digits
// and the digits go out; the meter spins over the emptying screen, locks on a β world line, and its
// tubes cool to dark one by one; then a second of empty screen.

const { big_digit } = run_board_theme_host_fonts
const { BOLD, bg, code_points, digit, fg, mixed, put, put_level, restyle, tear } =
	run_board_theme_host_grid
const { hash } = run_board_theme_host_hash
const { BLINK, COLOR, FIRST_BETA, LOCK_STEP } = run_board_theme_nixie_data
const { METER, METER_W } = run_board_theme_nixie_meter
const { is_due } = run_board_theme_nixie_opening

const SG_END = { dissolve: 36, lock: 56, cool: 70, cool_ticks: 6, dark: 98, ticks: 118 }
const SG_TO = FIRST_BETA
const SG_AMBER = `${fg(COLOR.amber)}${BOLD}`
const HALF = 2
// A cell breaks up into a digit at its own moment and goes out ten to twenty-one ticks later; one in
// five rolls bright, the rest sit dim.
const BREAK = {
	from_salt: 81,
	gone_salt: 82,
	still_salt: 83,
	bright_salt: 84,
	last: 10,
	scatter: 12,
}
const BRIGHT_SHARE = 0.2
// The last cell goes out within the tick before the latest `gone` a cell can draw.
const BREAK_END = SG_END.dissolve - 1 + BREAK.last + BREAK.scatter - 1
// The last tube has cooled by the time its share reaches 1.
const COOL_END = SG_END.cool + LOCK_STEP * (SG_TO.length - 1) + SG_END.cool_ticks
// Rows tear for the first fifty ticks, fewer each tick, up to five cells either way.
const TEARS = { ticks: 50, odds: 0.18, salt: 85, shift_salt: 86, center: 0.5, reach: 10 }
// The ending's two flashes.
const FLASHES = { first: 0, second: 3 }
// The tubes lock two ticks apart, then flash white for two ticks.
const LOCK_GAP = 2
const WHITE_TICKS = 2
const SPIN_SALT = 21

// One tube's look: its character, its glow and its unlit segments' color.
interface TubeLook {
	ch: string
	glow: string
	ghost: string
}

// The ending's part at its moment: the tick and the continuous time in ticks.
interface EndPart extends NixiePart {
	time: number
}

function rolled_cell(tick: number, x: number, y: number): Cell {
	if (hash(x, y, BREAK.bright_salt) < BRIGHT_SHARE) {
		return [digit(hash(x, Math.floor(tick / HALF), y)), `${fg(COLOR.dust)}${BOLD}`]
	}

	return [digit(hash(x, y, BREAK.still_salt)), fg(COLOR.settling)]
}

// A cell of the board as it breaks up at `time`: itself, a digit, then gone. It turns on the ticks it
// always did, each change at the cell's own moment through the tick before (`is_due`), so the cells
// due on one tick change one at a time across it.
function ended_cell(time: number, x: number, y: number, ch: string): Cell | undefined {
	const from_at = hash(x, y, BREAK.from_salt) * SG_END.dissolve
	const from = Math.floor(from_at)
	const lead = from_at - from

	if (!is_due(time, from, lead)) return undefined
	const gone = from + BREAK.last + Math.floor(hash(x, y, BREAK.gone_salt) * BREAK.scatter)

	if (ch === ' ' || is_due(time, gone, lead)) return [' ', 'body']

	return rolled_cell(Math.floor(time), x, y)
}

function ending_tears(part: NixiePart): void {
	const { grid, tick } = part

	if (tick >= TEARS.ticks) return

	for (let y = 0; y < grid.length; y++) {
		if (hash(tick, y, TEARS.salt) < TEARS.odds * (1 - tick / TEARS.ticks)) {
			tear(grid, y, Math.round((hash(tick, y, TEARS.shift_salt) - TEARS.center) * TEARS.reach))
		}
	}
}

function dissolve_row(row: Array<Cell>, y: number, time: number): void {
	for (const [x, [ch]] of row.entries()) {
		const cell = ended_cell(time, x, y, ch)

		if (cell) row[x] = cell
	}
}

function dissolve_board(part: EndPart): void {
	for (const [y, row] of part.grid.entries()) dissolve_row(row, y, part.time)

	ending_tears(part)
}

// One tube spinning, then locking white.
function locking_look(tick: number, index: number, ch: string): TubeLook | undefined {
	const lock_at = SG_END.lock + LOCK_GAP * index

	if (ch !== '.' && tick < lock_at) {
		return { ch: digit(hash(tick, index, SPIN_SALT)), glow: COLOR.spin, ghost: COLOR.ghost }
	}

	return tick < lock_at + WHITE_TICKS ? { ch, glow: COLOR.white, ghost: COLOR.ghost } : undefined
}

// One tube lit, then cooling to dark at `time`; none once it has. The share cooled is the tick's
// sixth on each tick and fades linearly toward the next tick's between.
function cooled_look(time: number, index: number, ch: string): TubeLook | undefined {
	const share = (time - SG_END.cool - LOCK_STEP * index) / SG_END.cool_ticks

	if (share >= 1) return undefined
	if (share <= 0) return { ch, glow: COLOR.amber, ghost: COLOR.ghost }

	return {
		ch,
		glow: mixed(COLOR.amber, COLOR.ghost, share),
		ghost: mixed(COLOR.ghost, COLOR.cold, share),
	}
}

// One tube of the meter at the board's own place at `time`: spinning, locking white, lit, then cooling.
function cooling_look(time: number, index: number): TubeLook | undefined {
	const ch = SG_TO.charAt(index)

	return locking_look(Math.floor(time), index, ch) ?? cooled_look(time, index, ch)
}

// Whether the ending moves between ticks at `time`: cells break up and go out, or tubes cool.
function is_ending_moving(time: number): boolean {
	return time < BREAK_END || (time >= SG_END.cool && time < COOL_END)
}

function cooling_label(part: NixiePart): void {
	const { grid, tick, api } = part
	const is_locked = tick >= SG_END.lock + LOCK_GAP * SG_TO.length
	const words = is_locked ? 'β ATTRACTOR FIELD' : 'WORLD LINE SHIFTING…'
	const style =
		!is_locked && tick % BLINK.every < BLINK.lit ? `${fg(COLOR.label)}${BOLD}` : SG_AMBER

	if (tick < SG_END.cool) put_level(grid, api.layout.level_spot, ` ${words}`, style)
}

function cooling_tube(part: EndPart, index: number, x: number): void {
	const look = cooling_look(part.time, index)

	if (!look) return
	big_digit(part.grid, { y: part.api.layout.area_top + METER.y, x }, look.ch, {
		style: `${fg(look.glow)}${BOLD}`,
		ghost: fg(look.ghost),
	})
}

function cooling_meter(part: EndPart): void {
	const { grid, api } = part
	let x = api.layout.edge - METER_W

	for (let row = 0; row < METER.rows; row++) {
		put(grid, { y: api.layout.area_top + METER.y + row, x: x - 1 }, ' '.repeat(METER_W + 1), 'body')
	}

	for (const [index, ch] of code_points(SG_TO).entries()) {
		cooling_tube(part, index, x)
		x += ch === '.' ? METER.point_step : METER.tube_step
	}

	cooling_label(part)
}

function ending_draw(part: EndPart): void {
	const { grid, tick, api } = part

	if (tick >= SG_END.dark) {
		api.blank_screen(grid)

		return
	}

	dissolve_board(part)
	cooling_meter(part)

	if (tick === FLASHES.first || tick === FLASHES.second) {
		restyle(
			grid,
			() => true,
			() => `${fg(COLOR.flash_ink)}${bg(COLOR.flash_paper)}`,
		)
	}
}

function nixie_ending(api: ThemeApi): ThemePart {
	return {
		ticks: SG_END.ticks,
		note: 'a world line shift: flashes, rows tear, the board dissolves into digits · the meter locks on β and its tubes cool one by one',
		draw: (grid, tick, state) => {
			ending_draw({ api, grid, tick, time: state.time })
		},
		// The board's cells break up and go out one by one, and the tubes cool, between ticks.
		moving: (state) => is_ending_moving(state.time),
	}
}

const run_board_theme_nixie_ending = { SG_END, cooling_look, ended_cell, nixie_ending }

export { run_board_theme_nixie_ending }
