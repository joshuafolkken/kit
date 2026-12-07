import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Cell,
	Grid,
	Point,
	ThemeApi,
	ThemePart,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_draw, type ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_menu } from './run-board-theme-rk800-menu'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'

// The rk800 theme's opening: the date card types on black; the screen turns to the ice-white menu
// of vertical light bars — the triangle, the title, and the menu row entering as bare bars, then
// labels, then the plate on CONTINUE, which pulses twice; the menu slides away and the chapter card
// stands in the middle — a tile, the first lane's plate, the board's name, the date and time; then
// the light bars lift off the board column by column, each cell flashing white as it shows. Its
// last frame is the board.

const { bg, code_points, put } = run_board_theme_host_grid
const { hash } = run_board_theme_host_hash
const { PAIR, screen_pane, share_of } = run_board_theme_draw
const { MENU, MODEL, OPEN, REVEAL, RGB, TRIANGLE } = run_board_theme_rk800_data
const { TILE, bar_style, entrance, is_entering, lane_labels } = run_board_theme_rk800_menu
const { bold, card_of, date_letters, ink, lapse, lay_date, mix, on, ring, ring_glyph } =
	run_board_theme_rk800_parts
const { letters_at } = run_board_theme_host_state

// The chapter card's rows under its tile: the title's and the date's.
const CARD_ROWS = { title: 3, date: 4 }

// The ice-white of column `x`, a light bar a few columns wide, `share` of the way up from the night.
function ice_at(x: number, share: number): string {
	const bar = hash(Math.floor(x / OPEN.bar_w), 0, OPEN.bar_salt)

	return mix(RGB.night, mix(RGB.ice_dim, RGB.ice_bright, bar), share)
}

// The whole screen as the light bars, nothing drawn on them yet.
function ice(grid: Grid, share: number): void {
	const columns = Array.from({ length: grid[0]?.length ?? 0 }, (_, x) => bg(ice_at(x, share)))

	for (const row of grid) {
		for (const [x, ground] of columns.entries()) row[x] = [' ', ground]
	}
}

// `text` over the light bars, each letter on its own column's ice.
function on_ice(grid: Grid, at: Point, text: string, lead: string): void {
	for (const [index, ch] of code_points(text).entries()) {
		const x = at.x + index

		put(grid, { y: at.y, x }, ch, `${lead}${bg(ice_at(x, 1))}`)
	}
}

// A color `shown` of the way in from the ice.
function faded(color: string, shown: number): string {
	return ink(mix(RGB.ice_bright, color, shown))
}

function title(draw: ThemeDraw, top: number, middle: number): void {
	const { grid } = draw

	for (const [row, line] of TRIANGLE.entries()) {
		const lead = ink(row % PAIR === 1 ? RGB.steel : RGB.plate)

		on_ice(grid, { y: top + row, x: middle - MENU.triangle_back }, line, lead)
	}

	on_ice(grid, { y: top + MENU.title_row, x: middle - MENU.title_back }, MENU.title, bold(RGB.ink))
	on_ice(grid, { y: top + MENU.sub_row, x: middle - MENU.sub_back }, MENU.sub, ink(RGB.steel))
}

// The plate on the menu's first label, `age` ticks into the menu with their fraction: it fades in
// last, on every frame, and pulses twice, on the tick, as the label is confirmed.
function menu_plate(grid: Grid, at: Point, age: number): void {
	const shown = entrance(age - OPEN.ice_ticks, 0, MENU.words.length).cursor
	const tick = Math.floor(age)
	const is_pulse = tick > MENU.pulse_after && tick % MENU.pulse_beat < MENU.pulse_lit
	const corner = faded(RGB.steel, shown)
	const ground = mix(RGB.ice_bright, is_pulse ? RGB.blue : RGB.steel, shown)

	if (shown <= 0) return
	on_ice(grid, at, '⌜', corner)
	put(grid, { y: at.y, x: at.x + 1 }, `   ${MENU.words[0] ?? ''}   `, on(RGB.white, ground))
	on_ice(grid, { y: at.y, x: at.x + MENU.plate_end }, '⌟', corner)
}

// A label of the menu row as it enters: a bare bar, its label on it, then the label alone on the ice.
function menu_item(draw: ThemeDraw, at: Point, index: number, age: number): void {
	const label = MENU.words[index] ?? ''
	const enter = entrance(age - OPEN.ice_ticks, index, MENU.words.length)
	const x = at.x + 1 + index * MENU.label_step
	const final = index === 0 ? RGB.ink : RGB.steel
	const bar = `   ${label}`.padEnd(MENU.bar_w)

	if (enter.bar > 0) put(draw.grid, { y: at.y, x }, bar, bar_style(enter, RGB.ice_bright, final))
	else if (enter.label > 0) {
		on_ice(draw.grid, { y: at.y, x: x + MENU.label_x - 1 }, label, ink(final))
	}
}

// The menu's parts round the column `middle`: the triangle and the title, and the menu row entering,
// `age` ticks into the menu with their fraction — its bars show on the tick, its fades run on every
// frame.
function menu_parts(draw: ThemeDraw, top: number, middle: number, age: number): void {
	const at = { y: top + MENU.row, x: middle - MENU.left }

	title(draw, top, middle)

	for (const index of MENU.words.keys()) menu_item(draw, at, index, age)

	menu_plate(draw.grid, at, age)
}

function menu_screen(draw: ThemeDraw): void {
	const { api, grid, tick } = draw
	const { w, h } = api.layout
	const age = tick - OPEN.menu_from
	const moment = age + lapse(draw.s)
	const middle = Math.max(MENU.margin + MENU.left, Math.floor(w / PAIR))
	const top = Math.max(1, Math.floor(h * MENU.top))

	ice(grid, moment / OPEN.ice_ticks)
	if (age < OPEN.ice_ticks) return
	menu_parts(draw, top, middle, moment)
	on_ice(grid, { y: 1, x: w - OPEN.ring_back }, ring_glyph(tick), bold(RGB.steel))
}

// The chapter's plate on the ice, a right-angle line from its end down to the title under it.
function card_plate(grid: Grid, at: Point, label: string, shown: number): void {
	const end = at.x + label.length + PAIR + 1
	const wire = faded(RGB.steel, shown)

	on_ice(grid, at, '⌜', wire)
	put(
		grid,
		{ y: at.y, x: at.x + 1 },
		` ${label} `,
		on(RGB.white, mix(RGB.ice_bright, RGB.plate, shown)),
	)
	on_ice(grid, { y: at.y, x: end }, '⌟─┐', wire)
	on_ice(grid, { y: at.y + 1, x: end + PAIR }, '│', wire)
}

// The board's date and time under the card's title, in the date card's manner.
function card_date(draw: ThemeDraw, at: Point, shown: number): void {
	const card = card_of(draw.api)

	if (!card) return
	const lead = card.date === '' ? '' : `${card.date}  `

	on_ice(draw.grid, at, `${lead}${card.half}`, faded(RGB.steel, shown))
	on_ice(
		draw.grid,
		{ y: at.y, x: at.x + lead.length + card.half.length + 1 },
		card.time,
		faded(RGB.ink, shown),
	)
}

// The chapter card round the column `at.x`: the slanted tile, the plate of the first lane, the
// board's name as a large thin title, the date and time, and two small ornaments.
function chapter_card(draw: ThemeDraw, at: Point, shown: number): void {
	const { api, grid } = draw
	const name = code_points(MODEL.board.toUpperCase()).join(' ')
	const x = at.x - Math.floor(name.length / PAIR)
	const { y } = at

	on_ice(grid, { y, x: x + 1 }, TILE, faded(RGB.plate, shown))
	on_ice(grid, { y, x: x + name.length }, '+', faded(RGB.steel, shown))
	card_plate(grid, { y: y + 1, x }, lane_labels(api)[0] ?? '', shown)
	on_ice(grid, { y: y + CARD_ROWS.title, x }, name, faded(RGB.ink, shown))
	card_date(draw, { y: y + CARD_ROWS.date, x }, shown)
	on_ice(grid, { y: y + CARD_ROWS.date, x: x + name.length + PAIR }, '·', faded(RGB.steel, shown))
}

// Whether the menu slides away through the opening's `tick`.
function is_sliding(tick: number): boolean {
	return tick >= OPEN.chapter_from && tick < OPEN.chapter_from + OPEN.slide
}

// Between the menu and the reveal: the menu slides away to the left, on every frame, then the
// chapter card fades in.
function chapter_screen(draw: ThemeDraw): void {
	const { api, grid, tick } = draw
	const { w, h } = api.layout
	const since = tick - OPEN.chapter_from
	const middle = Math.max(MENU.margin + MENU.left, Math.floor(w / PAIR))
	const top = Math.max(1, Math.floor(h * MENU.top))
	const slid = Math.round(middle - (since + lapse(draw.s)) * Math.ceil(w / OPEN.slide))

	ice(grid, 1)

	if (since < OPEN.slide) menu_parts(draw, top, slid, OPEN.chapter_from - OPEN.menu_from)
	else {
		chapter_card(
			draw,
			{ y: top + OPEN.card_row, x: middle },
			share_of(since + lapse(draw.s), OPEN.slide, OPEN.card_fade),
		)
	}

	on_ice(grid, { y: 1, x: w - OPEN.ring_back }, ring_glyph(tick), bold(RGB.steel))
}

// The light bars as each column has them, whatever the moment: how much later than the first its bar
// lifts, and the ice cell it shows until then. Both depend on the column alone, so they are worked out
// once a theme, a column at a time as the rows reach it; every row of a column shares its ice cell,
// which no one changes in place (a grid is drawn afresh each frame and only read once drawn).
interface Bars {
	delays: Array<number>
	covered: Array<Cell>
}

// The bars' tables reaching `width` columns.
function widened(bars: Bars, width: number): void {
	for (let x = bars.covered.length; x < width; x++) {
		bars.delays.push(hash(Math.floor(x / REVEAL.column), REVEAL.salt, REVEAL.salt) * REVEAL.spread)
		bars.covered.push([' ', bg(ice_at(x, 1))])
	}
}

// The cell at column `x` `since` ticks after its light bar lifts: ice before, a white flash as it
// shows, then itself.
function revealed(bars: Bars, cell: Cell, x: number, since: number): Cell {
	if (since < 0) return bars.covered[x] ?? cell

	return since < REVEAL.flash ? [cell[0], on(RGB.ink, RGB.ice_bright)] : cell
}

// The light bars lift, each a few columns wide at a moment of its own, the lower rows a little later;
// `elapsed` runs on through the tick, so a bar's edge falls a row at a time.
function reveal(grid: Grid, elapsed: number, bars: Bars): void {
	for (const [y, row] of grid.entries()) {
		const rise = Math.min(REVEAL.rise_max, y * REVEAL.rise)

		widened(bars, row.length)

		for (const [x, cell] of row.entries()) {
			row[x] = revealed(bars, cell, x, elapsed - REVEAL.lead - (bars.delays[x] ?? 0) - rise)
		}
	}
}

// The date card typing on the empty screen, two letters a tick one at a time, the ring waiting top
// right.
function date_screen(draw: ThemeDraw): void {
	const { api, grid, tick } = draw
	const { w, h } = api.layout
	const pane = screen_pane(draw)
	const card = card_of(api)
	const at = { x: OPEN.card_x, y: Math.max(0, h - OPEN.card_up) }

	api.blank_screen(grid)
	if (card) lay_date(pane, at, card, letters_at(tick + lapse(draw.s), OPEN.letter_ms, 0))
	ring(pane, { x: w - OPEN.ring_back, y: 1 }, tick, RGB.blue)
}

function opening_draw(draw: ThemeDraw, bars: Bars): void {
	const { grid, tick } = draw

	if (tick >= OPEN.reveal_from) reveal(grid, tick + lapse(draw.s) - OPEN.reveal_from, bars)
	else if (tick >= OPEN.chapter_from) chapter_screen(draw)
	else if (tick >= OPEN.menu_from) menu_screen(draw)
	else date_screen(draw)
}

// Whether the date card types through the opening's `tick`.
function is_dating(api: ThemeApi, tick: number): boolean {
	const card = card_of(api)
	const is_short = card !== undefined && letters_at(tick, OPEN.letter_ms, 0) < date_letters(card)

	return tick < OPEN.menu_from && is_short
}

// Whether the menu screen's colours fade through the opening's `tick`: the ice comes up, the menu
// row's labels, bars and plate fade in and out.
function is_menu_fading(tick: number): boolean {
	const age = tick - OPEN.menu_from

	return age >= 0 && (age < OPEN.ice_ticks || is_entering(age - OPEN.ice_ticks, MENU.words.length))
}

// Whether the chapter card fades in through the opening's `tick`.
function is_card_fading(tick: number): boolean {
	const since = tick - OPEN.chapter_from

	return since >= OPEN.slide && since < OPEN.slide + OPEN.card_fade
}

// Whether the light bars lift through the opening's `tick`: from the first bar's moment to the last
// cell's flash.
function is_revealing(tick: number): boolean {
	const elapsed = tick - OPEN.reveal_from
	const last = REVEAL.lead + REVEAL.spread + REVEAL.rise_max + REVEAL.flash

	return elapsed >= REVEAL.lead && elapsed < last
}

// Whether something leaves the screen through the opening's `tick`: the menu slides away, the light
// bars lift.
function is_leaving(tick: number): boolean {
	return is_sliding(tick) || is_revealing(tick)
}

// Whether the opening moves between ticks at its `tick`: the date card types, the menu screen
// fades, the menu slides away, the chapter card fades in, the light bars lift.
function is_moving(api: ThemeApi, tick: number): boolean {
	const is_fading = (tick < OPEN.chapter_from && is_menu_fading(tick)) || is_card_fading(tick)

	return is_dating(api, tick) || is_leaving(tick) || is_fading
}

function opening_of(api: ThemeApi): ThemePart {
	const bars: Bars = { delays: [], covered: [] }

	return {
		ticks: OPEN.reveal_from + OPEN.reveal_ticks,
		note: 'the date card types on black · the ice-white menu, its plate on CONTINUE · the light panels lift off the board',
		draw: (grid, tick, state) => {
			opening_draw({ api, grid, s: state, tick }, bars)
		},
		moving: (state) => is_moving(api, state.tick),
	}
}

const run_board_theme_rk800_opening = { faded, ice_at, opening_of }

export { run_board_theme_rk800_opening }
