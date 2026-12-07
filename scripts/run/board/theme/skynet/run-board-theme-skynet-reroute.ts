import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Grid,
	ThemeLayout,
	ThemePart,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_skynet_blocks } from './run-board-theme-skynet-blocks'
import {
	run_board_theme_skynet_circuit,
	type Area,
	type Mark,
} from './run-board-theme-skynet-circuit'
import { run_board_theme_skynet_opening } from './run-board-theme-skynet-opening'
import { run_board_theme_skynet_reroute_times } from './run-board-theme-skynet-reroute-times'
import { run_board_theme_skynet_route, type Route } from './run-board-theme-skynet-route'
import {
	run_board_theme_skynet_words,
	type Band,
	type Typing,
} from './run-board-theme-skynet-words'

// The TERMINATOR theme's opening: the reboot's static and glitches up to the orange panel
// (`run-board-theme-skynet-opening.ts`), the square waiting over them, then the panel as the 1080p
// section of YouTube D8kezWRetKA shows it, every action at the film's own moment
// (`run-board-theme-skynet-reroute-times.ts`), drawn between ticks where it falls between them: the
// panel growing from its centre as it fades in (the growth the user's; the film only fades), the
// circuit in dark red, white pads scattered over it, REROUTE typed at the film's speed, ALTERNATE
// POWER after it as the white route runs left to right to a triangle node, and the cut. The words
// stand in large letters inside the panel near the screen's middle (the user's request; the film sets
// them small under it).

const { BOLD, bg, fg, put, tear } = run_board_theme_host_grid
const { CLOCK_GRAIN_MS, TICK_MS } = run_board_theme_host_state
const { draw_reboot, is_glitch } = run_board_theme_skynet_opening
const { draw_blocks, letter_moments } = run_board_theme_skynet_blocks
// The side blocks' letters' moments, for the frames between ticks.
const LETTERS = letter_moments()
const { at_share, tiny_row, traces } = run_board_theme_skynet_circuit
const { pads_of, route_of } = run_board_theme_skynet_route
const { band_of, draw_words } = run_board_theme_skynet_words
const { FILM, is_within, next_moment, step_value, tear_shift } =
	run_board_theme_skynet_reroute_times

// Film words (D8kezWRetKA 9.20 and 9.92). REROUTE's glyphs 3-4 are smeared in every frame read; the
// 1080p frame at 9.60 reads them O and U.
const WORDS = { first: 'REROUTE', second: 'ALTERNATE POWER' }
// The panel's sides as shares of the picture.
const PLACE = { left: 0.15, right: 0.83, top: 0.11, bottom: 0.84 }
// The panel's share of its size as it starts to grow (value ours).
const GROW_FROM = 0.2
const HALF = 2
// The route's area: under the panel's top row, over a clear row above the words; drawn from 3 rows.
const ROUTE_ROWS = { above_words: 2, least: 3 }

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
	route: `${fg(ROUTE)}${BOLD}${bg(FILL)}`,
	region: `${fg(TRACE)}${bg(REGION)}`,
	pad: `${fg(PAD)}${BOLD}${bg(FILL)}`,
	words: [`${fg(TEXT)}${BOLD}${bg(FILL)}`, `${fg(CURSOR)}${bg(FILL)}`] as const,
	waiting: fg(CURSOR),
}
// The route and the node from ALTERNATE POWER whole (3.40 s), and brighter from 3.483 s: each cell's
// colour the frames' mean over the part (the route's stroke thins at 3.40, whole again at 3.483; the
// node's inside and outline pale toward white).
const LIGHTS = {
	node: { route: '170;184;184', outline: '247;206;193', region: '230;172;166' },
	bright: { route: '189;221;230', outline: '244;216;210', region: '228;206;204' },
}

// What a layout draws from the panel on, worked out once.
interface Scene {
	panel: Area
	band: Band
	area: Area
	traces: Array<Mark>
	route: Route | undefined
	pads: Array<Mark>
}

// The film's moment, in ms from the cut, a frame `tick` (and the share of it gone by) into the part.
function film_ms(tick: number, state: ThemeState): number {
	return (tick + state.time - state.tick) * TICK_MS + CLOCK_GRAIN_MS
}

function share_of(size: number, share: number): number {
	return Math.round(share * (size - 1))
}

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

// Whether a circuit mark keeps off the words' rows and the clear row each side of them.
function is_clear(band: Band, mark: Mark): boolean {
	return mark.y < band.top - 1 || mark.y > band.top + band.rows
}

function scene_of(layout: ThemeLayout): Scene {
	const panel = panel_of(layout)
	const band = band_of(panel, layout.h, [WORDS.first, WORDS.second])
	const bottom = panel.y + panel.h - 1
	const drawn = [...traces(panel), ...tiny_row(panel, panel.y), ...tiny_row(panel, bottom)]
	const height = band.top - panel.y - ROUTE_ROWS.above_words
	const area = { x: panel.x, y: panel.y + 1, w: panel.w, h: height }
	const has_route = area.h >= ROUTE_ROWS.least

	return {
		panel,
		band,
		area,
		traces: drawn.filter((mark) => is_clear(band, mark)),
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

// How far the panel has grown and faded in at `ms`, from `GROW_FROM` to whole.
function growth(ms: number): number {
	const { from, whole } = FILM.panel

	return Math.min(1, GROW_FROM + ((1 - GROW_FROM) * (ms - from)) / (whole - from))
}

// The panel `share` grown about its centre, across and down alike.
function grown(panel: Area, share: number): Area {
	const width = Math.max(1, Math.round(panel.w * share))
	const height = Math.max(1, Math.round(panel.h * share))

	return {
		x: panel.x + Math.floor((panel.w - width) / HALF),
		y: panel.y + Math.floor((panel.h - height) / HALF),
		w: width,
		h: height,
	}
}

// The panel's style `share` of the way from its dim first look to its whole one.
function faded(share: number): string {
	const from = HALF_FILL.split(';').map(Number)
	const mixed = FILL.split(';').map((to, at) =>
		Math.round((from[at] ?? 0) * (1 - share) + Number(to) * share),
	)

	return `${fg(TRACE)}${bg(mixed.join(';'))}`
}

// The route's, the outline's and the node's inside styles at `ms`: as drawn until ALTERNATE POWER is
// whole, then the film's two later looks (`LIGHTS`).
function lit(ms: number): { route: string; outline: string; region: string } {
	if (ms < FILM.node) return { route: STYLES.route, outline: STYLES.panel, region: STYLES.region }
	const light = ms < FILM.bright ? LIGHTS.node : LIGHTS.bright

	return {
		route: `${fg(light.route)}${BOLD}${bg(FILL)}`,
		outline: `${fg(light.outline)}${BOLD}${bg(FILL)}`,
		region: `${fg(TRACE)}${bg(light.region)}`,
	}
}

// The route: its node always, its outline white once ALTERNATE POWER is whole, the label and the band
// as far right as the film's route has run.
function route(grid: Grid, scene: Scene, ms: number): void {
	const drawn = scene.route

	if (!drawn) return
	const reach = step_value(FILM.route, ms)
	const styles = lit(ms)

	marks(grid, drawn.node.region, styles.region)
	marks(grid, drawn.node.outline, styles.outline)
	if (reach === 0) return
	const edge = at_share(scene.area, { x: reach, y: 0 }).x

	marks(grid, drawn.label, styles.route)
	marks(
		grid,
		drawn.band.filter((mark) => mark.x <= edge),
		styles.route,
	)
}

function pads(grid: Grid, list: ReadonlyArray<Mark>, ms: number): void {
	const { every, off, on } = FILM.pads

	for (const [turn, pad] of list.entries()) {
		if (ms >= on + turn * every && ms < off + turn * every) put(grid, pad, pad.ch, STYLES.pad)
	}
}

function typing_at(ms: number): Typing {
	if (ms < FILM.second.at) {
		return {
			word: WORDS.first,
			letters: step_value(FILM.first.letters, ms),
			is_text_on: true,
			is_cursor_on: !is_within(FILM.first.cursor_off, ms),
		}
	}

	return {
		word: WORDS.second,
		letters: step_value(FILM.second.letters, ms),
		is_text_on: !is_within(FILM.second.text_off, ms),
		is_cursor_on: true,
	}
}

function torn(grid: Grid, panel: Area, ms: number): void {
	const tick = Math.floor(ms / TICK_MS)

	for (let { y } = panel; y < panel.y + panel.h; y++) {
		tear(grid, y, tear_shift(y, tick))
	}
}

function panel_draw(grid: Grid, scene: Scene, ms: number): void {
	const share = growth(ms)

	fill(grid, grown(scene.panel, share), share < 1 ? faded(share) : STYLES.panel)

	if (ms >= FILM.panel.circuit) {
		marks(grid, scene.traces, STYLES.panel)
		pads(grid, scene.pads, ms)
		route(grid, scene, ms)
	}

	draw_words(grid, scene, typing_at(ms), STYLES.words)
	if (is_within(FILM.tears, ms)) torn(grid, scene.panel, ms)
}

// Before the panel: the square alone where REROUTE's first letter will stand — the same square the
// panel shows there from 2.10 s, on the board under the vision — lit in the film's stretches.
function waiting(grid: Grid, scene: Scene, ms: number): void {
	if (!is_within(FILM.waiting, ms)) return
	const typing = { word: WORDS.first, letters: 0, is_text_on: false, is_cursor_on: true }

	draw_words(grid, scene, typing, [STYLES.words[0], STYLES.waiting])
}

// One frame `tick` into the part: the reboot with the square waiting over it before the panel, then
// the panel; the side blocks over either but a glitch frame.
function reroute_draw(
	grid: Grid,
	place: { scene: Scene; layout: ThemeLayout },
	tick: number,
	ms: number,
): void {
	const { layout, scene } = place

	if (ms < FILM.panel.from) {
		draw_reboot(grid, layout, tick, (over) => {
			waiting(over, scene, ms)
		})
	} else {
		panel_draw(grid, scene, ms)
	}

	if (!is_glitch(tick)) draw_blocks(grid, { panel: scene.panel, layout }, ms)
}

// The panel grows between the film's moments; everything else changes on one of them.
function is_growing(state: ThemeState): boolean {
	const ms = film_ms(state.tick, state)

	return ms >= FILM.panel.from && growth(ms) < 1
}

function next_change(state: ThemeState): number {
	const ms = film_ms(state.tick, state)
	const letter = LETTERS.find((moment) => moment > ms) ?? Infinity

	return Math.min(next_moment(ms), letter) / TICK_MS
}

function skynet_reroute(layout: ThemeLayout): ThemePart {
	const place = { scene: scene_of(layout), layout }

	return {
		ticks: FILM.cut / TICK_MS,
		note: 'the machine reboots: static, the red vision through glitches, an orange circuit panel, REROUTE · ALTERNATE POWER as the route connects',
		draw: (grid, tick, state) => {
			reroute_draw(grid, place, tick, film_ms(tick, state))
		},
		moving: is_growing,
		next_change,
	}
}

const run_board_theme_skynet_reroute = { skynet_reroute }

export { run_board_theme_skynet_reroute }
