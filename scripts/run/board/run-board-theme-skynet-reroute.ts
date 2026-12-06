import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Grid, ThemeLayout, ThemePart } from './run-board-theme-host-types'
import {
	run_board_theme_skynet_circuit,
	type Area,
	type Mark,
} from './run-board-theme-skynet-circuit'
import { run_board_theme_skynet_opening } from './run-board-theme-skynet-opening'
import { run_board_theme_skynet_route, type Route } from './run-board-theme-skynet-route'
import {
	run_board_theme_skynet_words,
	type Band,
	type Typing,
} from './run-board-theme-skynet-words'

// The TERMINATOR theme's opening, second version: the reboot as before up to the orange panel
// (`run-board-theme-skynet-opening.ts`, kept whole as the earlier version), then the panel as the
// 1080p section of YouTube D8kezWRetKA shows it (times from the cut at 7.00 s): a circuit board in
// dark red (2.20 s), white pads scattered over it (2.3-2.9 s), the white route drawn left to right to
// a triangle node (3.27-3.40 s) — on the board, over ALTERNATE POWER's typing, first letter to last,
// so it can be seen — and the words in large letters inside the panel near the screen's middle (the
// user's request; the film sets them small under it). REROUTE is held to be read: 27 ticks where the
// film holds it 0.58 s, the extra time put in as REROUTE completes; ALTERNATE POWER keeps the film's
// 2.1 s to the cut. Read frame by frame at 60 fps: REROUTE's text stays lit and its square flickers;
// ALTERNATE POWER's text blinks off nine times, its square steady.

const { BOLD, bg, fg, put, tear } = run_board_theme_host_grid
const { TICK_MS, letters_at, typing_ticks } = run_board_theme_host_state
const { PLACE, WORDS, share_of, skynet_opening } = run_board_theme_skynet_opening
const { tiny_row, traces } = run_board_theme_skynet_circuit
const { pads_of, route_of } = run_board_theme_skynet_route
const { band_of, draw_words } = run_board_theme_skynet_words

// The panel fades in (2.10, half lit for one tick), the circuit shows and REROUTE types (2.20).
const PANEL_AT = 42
const FIRST_AT = 44
// Shown whole this long at the least (theme-finish.md → "Reading"), then ALTERNATE POWER types.
const READ_TICKS = 27
const FIRST_DONE = FIRST_AT + typing_ticks(WORDS.first.length) - 1
const SECOND_AT = FIRST_DONE + READ_TICKS
const SECOND_DONE = SECOND_AT + typing_ticks(WORDS.second.length) - 1
// ALTERNATE POWER complete (3.40) to the cut (5.50).
const HOLD_TICKS = 42
const CUT = SECOND_DONE + HOLD_TICKS
// The film's REROUTE replaced (3.017); its later moments fall that much later on the board.
const FILM_SECOND_MS = 3017
const SHIFT_MS = SECOND_AT * TICK_MS - FILM_SECOND_MS
// REROUTE's square: off on these ticks before ALTERNATE POWER, the film's 0.58 s (12 ticks) repeated
// back over the longer hold, from the second tick after the word is whole.
const FLICKER = { round: 12, off: new Set([2, 3, 9, 10]), from: FIRST_DONE + 2 }
// ALTERNATE POWER's text off, ticks after it is whole: the film's nine dark phases, 67-92 ms each,
// every edge on its nearest tick.
const BLINK_OFF = new Set([2, 3, 6, 7, 11, 15, 16, 19, 20, 23, 24, 29, 33, 37])
// The pads: the first at 2.30, one more a tick; each gone 2.60 + its turn × 50 ms, the last at 2.90.
const PADS = { on: 46, off_film_ms: 2600 }
// The film's tears: one in REROUTE's hold (2.73), as REROUTE is replaced, one as ALTERNATE POWER
// types (3.17); one tick each, rows moved by these cells in turn (values ours).
const TEAR_FILM_MS = [2733, FILM_SECOND_MS, 3167]
const TEAR_SHIFT = [0, 5, -3, 8, 0, -6, 2, -9, 4, 0]

const FILL = '250;107;31'
const HALF_FILL = '181;45;25'
const TRACE = '235;49;16'
const ROUTE = '184;222;223'
const REGION = '240;176;140'
const TEXT = '158;232;250'
const CURSOR = '102;224;241'
const PAD = '255;255;255'
const STYLES = {
	panel: `${fg(TRACE)}${bg(FILL)}`,
	half: `${fg(TRACE)}${bg(HALF_FILL)}`,
	route: `${fg(ROUTE)}${BOLD}${bg(FILL)}`,
	region: `${fg(TRACE)}${bg(REGION)}`,
	pad: `${fg(PAD)}${BOLD}${bg(FILL)}`,
	words: [`${fg(TEXT)}${BOLD}${bg(FILL)}`, `${fg(CURSOR)}${bg(FILL)}`] as const,
}

// What a layout draws from the panel on, worked out once.
interface Scene {
	panel: Area
	band: Band
	traces: Array<Mark>
	route: Route | undefined
	pads: Array<Mark>
}

function tick_after(film_ms: number): number {
	return Math.round((film_ms + SHIFT_MS) / TICK_MS)
}

const TEARS = new Set(TEAR_FILM_MS.map((ms) => tick_after(ms)))

function panel_of(layout: ThemeLayout): Area {
	const x = share_of(layout.w, PLACE.left)
	const y = share_of(layout.h, PLACE.top)

	return {
		x,
		y,
		w: share_of(layout.w, PLACE.right) - x + 1,
		h: share_of(layout.h, PLACE.bottom) - y + 1,
	}
}

function scene_of(layout: ThemeLayout): Scene {
	const panel = panel_of(layout)
	const band = band_of(panel, layout.h, [WORDS.first, WORDS.second])
	const is_clear = (mark: Mark): boolean => mark.y < band.top - 1 || mark.y > band.top + band.rows
	const bottom = panel.y + panel.h - 1
	const drawn = [...traces(panel), ...tiny_row(panel, panel.y), ...tiny_row(panel, bottom)]
	const area = { x: panel.x, y: panel.y + 1, w: panel.w, h: band.top - panel.y - 2 }
	const has_route = area.h >= 3

	return {
		panel,
		band,
		traces: drawn.filter(is_clear),
		route: has_route ? route_of(area) : undefined,
		pads: has_route ? pads_of(area) : [],
	}
}

function marks(grid: Grid, list: ReadonlyArray<Mark>, style: string): void {
	for (const mark of list) put(grid, mark, mark.ch, style)
}

function fill(grid: Grid, panel: Area, style: string): void {
	for (let { y } = panel; y < panel.y + panel.h; y++) {
		put(grid, { x: panel.x, y }, ' '.repeat(panel.w), style)
	}
}

// The route's letters: ALTERNATE POWER's typed, the route as far along as the word.
function route_share(tick: number): number {
	if (tick < SECOND_AT) return 0

	return Math.min(1, letters_at(tick - SECOND_AT) / WORDS.second.length)
}

function route(grid: Grid, drawn: Route, tick: number): void {
	const share = route_share(tick)

	marks(grid, drawn.node.region, STYLES.region)
	marks(grid, drawn.node.outline, tick >= SECOND_DONE ? STYLES.route : STYLES.panel)
	if (share === 0) return
	marks(grid, drawn.label, STYLES.route)
	marks(grid, drawn.band.slice(0, Math.ceil(drawn.band.length * share)), STYLES.route)
}

function pads(grid: Grid, list: ReadonlyArray<Mark>, tick: number): void {
	for (const [turn, pad] of list.entries()) {
		const is_on = tick >= PADS.on + turn && tick < tick_after(PADS.off_film_ms + turn * TICK_MS)

		if (is_on) put(grid, pad, pad.ch, STYLES.pad)
	}
}

function circuit(grid: Grid, scene: Scene, tick: number): void {
	marks(grid, scene.traces, STYLES.panel)
	if (!scene.route) return
	pads(grid, scene.pads, tick)
	route(grid, scene.route, tick)
}

function is_flicker_off(tick: number): boolean {
	return tick >= FLICKER.from && FLICKER.off.has((SECOND_AT - tick) % FLICKER.round)
}

function typing_at(tick: number): Typing {
	if (tick < SECOND_AT) {
		const letters = tick < FIRST_AT ? 0 : letters_at(tick - FIRST_AT)

		return { word: WORDS.first, letters, is_text_on: true, is_cursor_on: !is_flicker_off(tick) }
	}

	const is_text_on = !BLINK_OFF.has(tick - SECOND_DONE)

	return {
		word: WORDS.second,
		letters: letters_at(tick - SECOND_AT),
		is_text_on,
		is_cursor_on: true,
	}
}

function torn(grid: Grid, panel: Area, tick: number): void {
	for (let { y } = panel; y < panel.y + panel.h; y++) {
		tear(grid, y, TEAR_SHIFT[(y + tick) % TEAR_SHIFT.length] ?? 0)
	}
}

function panel_draw(grid: Grid, scene: Scene, tick: number): void {
	fill(grid, scene.panel, tick === PANEL_AT ? STYLES.half : STYLES.panel)
	if (tick >= FIRST_AT) circuit(grid, scene, tick)
	draw_words(grid, scene, typing_at(tick), STYLES.words)
	if (TEARS.has(tick)) torn(grid, scene.panel, tick)
}

function skynet_reroute(layout: ThemeLayout): ThemePart {
	const earlier = skynet_opening(layout)
	let scene: Scene | undefined

	return {
		ticks: CUT,
		note: 'the machine reboots: static, the red vision through glitches, an orange circuit panel, REROUTE · ALTERNATE POWER as the route connects',
		draw: (grid, tick, state) => {
			if (tick < PANEL_AT) {
				earlier.draw(grid, tick, state)

				return
			}

			scene ??= scene_of(layout)
			panel_draw(grid, scene, tick)
		},
	}
}

// The moments the opening's sound follows (`run-board-sound-skynet-opening.ts`): how much later than
// the film the board's REROUTE hold runs, ALTERNATE POWER whole, the cut.
const REROUTE_TIMES = { shift_ms: SHIFT_MS, done_ms: SECOND_DONE * TICK_MS, cut_ms: CUT * TICK_MS }

const run_board_theme_skynet_reroute = { REROUTE_TIMES, skynet_reroute }

export { run_board_theme_skynet_reroute }
