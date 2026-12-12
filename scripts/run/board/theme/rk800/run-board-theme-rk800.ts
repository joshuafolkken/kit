import { run_board_theme_host_flash } from '#scripts/run/board/theme/host/run-board-theme-host-flash'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Point,
	ThemeApi,
	ThemeLayout,
	ThemeModule,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_draw, type ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rk800_after } from './run-board-theme-rk800-after'
import { run_board_theme_rk800_analysis } from './run-board-theme-rk800-analysis'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_ending } from './run-board-theme-rk800-ending'
import { run_board_theme_rk800_header } from './run-board-theme-rk800-header'
import { run_board_theme_rk800_idle } from './run-board-theme-rk800-idle'
import { run_board_theme_rk800_led } from './run-board-theme-rk800-led'
import { run_board_theme_rk800_link } from './run-board-theme-rk800-link'
import { run_board_theme_rk800_moving } from './run-board-theme-rk800-moving'
import { run_board_theme_rk800_note } from './run-board-theme-rk800-note'
import { run_board_theme_rk800_opening } from './run-board-theme-rk800-opening'
import { run_board_theme_rk800_panel, type PanelLook } from './run-board-theme-rk800-panel'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_rules } from './run-board-theme-rk800-rules'
import { run_board_theme_rk800_stamp } from './run-board-theme-rk800-stamp'
import { run_board_theme_rk800_wall, type WallWash } from './run-board-theme-rk800-wall'
import { run_board_theme_rk800_watch } from './run-board-theme-rk800-watch'

// The rk800 theme: the screens of Detroit: Become Human — night navy, grey-blue text, steel-blue
// rules — each part drawn as the confirmed design draws it, placed by the board's own layout.
// Idle: the choice list △ □ ○ ✕ with its fading cursor plate, the breathing triangle, the date card;
// a faint blue scan band passes down the board now and then, and a reticle watches a number.
// PROGRESS: the clue analysis in the panel and on the rules; the board eases into scan mode,
// brackets hop over the data.
// ROW: the board enters scan mode, panes of light spreading from its centre; the reconstruction
// view takes THROUGHPUT and USAGE — each clue's pin, then its caption, over the timeline whose
// head plays to the first and rewinds to the second — while the panel plays the investigation in
// its order: each clue analysed, RECONSTRUCT, the padlock. Time stops for the rest of the board —
// its rings stand still — until the view closes and the board leaves scan mode.
// NOTICE: the wall scene in its order (video v9C24l-zNEs, 191 to 226 s). The order is stamped in
// the header and the board freezes grey at once; the red wall of orders cuts in, takes two
// crashes, each with a burst of red fragments, cracks from the palm and shatters at the peak;
// colour returns in a ring and the objective is stamped.
// Always: the lanes' marks as LEDs (`run-board-theme-rk800-led.ts`) and the small notices on the
// THROUGHPUT rule (`run-board-theme-rk800-note.ts`).

const { notice_trace } = run_board_theme_host_flash
const { put_level } = run_board_theme_host_grid
const { NOTICE_END, PEAK_TICKS } = run_board_theme_host_state
const { share_of } = run_board_theme_draw
const { MODEL, RGB, SCAN, STRESS, WALL, theme_colors, theme_notes } = run_board_theme_rk800_data
const { after } = run_board_theme_rk800_after
const { analysis, hopping_brackets, is_analyzing, scan_mode } = run_board_theme_rk800_analysis
const { close, open } = run_board_theme_rk800_header
const { glitch, rule_glints, scan_tint } = run_board_theme_rk800_idle
const { SPINNER, leds, still_rings } = run_board_theme_rk800_led
const { link } = run_board_theme_rk800_link
const { note } = run_board_theme_rk800_note
const { idle } = run_board_theme_rk800_panel
const { ink, mix } = run_board_theme_rk800_parts
const { rule_bar, rule_inks } = run_board_theme_rk800_rules
const { held_since, is_stamping, stamp } = run_board_theme_rk800_stamp
const { build, freeze, hits_passed, wall_age, wall_washes } = run_board_theme_rk800_wall
const { watch } = run_board_theme_rk800_watch

// Whether an event plays: the wall or its mark, the reconstruction, or the analysis.
function is_playing(state: ThemeState): boolean {
	return wall_age(state) >= 0 || is_stamping(state) || is_analyzing(state)
}

// The stress the level reads: the board's real level, calm where none is given; through a NOTICE
// its own climb to the peak, counting on every frame, and its ease back, on the tick: under a step a
// tick, it skips no number there.
function stress_of(state: ThemeState, age: number): number {
	if (age < 0) return (STRESS.calm - (state.event.level ?? STRESS.calm)) * STRESS.step + STRESS.base

	const { notice } = state
	const climb = (age + notice.lapse) / PEAK_TICKS
	const share = notice.is_typing ? climb : 1 - share_of(notice.cooled, 0, NOTICE_END)

	return Math.round(share * STRESS.full)
}

// How the panel stands a NOTICE `age` ticks old, at rest below 0: the mark from its peak, the alarm
// until then, the wall's hits, and the stress the level reads.
function panel_look(state: ThemeState, age: number, hits: number): PanelLook {
	return {
		has_mark: age >= PEAK_TICKS,
		is_alarm: age >= 0 && age < PEAK_TICKS,
		hits,
		stress: stress_of(state, age),
	}
}

// This theme's own level, flush with the rule's right end: blue, red through a NOTICE.
function level(draw: ThemeDraw, age: number): void {
	const { api, grid, s } = draw
	const text = ` STRESS ${String(stress_of(s, age))}%`

	put_level(grid, api.layout.level_spot, text, ink(age < 0 ? RGB.blue : RGB.red))
}

// PROGRESS: scan mode on the board, the bar on the rules, brackets on the data, the analysis in the panel.
function analyzing(draw: ThemeDraw): void {
	scan_mode(draw)
	rule_bar(draw)
	hopping_brackets(draw)
	analysis(draw)
}

// Idle: the panel and its link line, the reticle that watches a number, the glints along the rules
// and the glitch.
function resting(draw: ThemeDraw): void {
	idle(draw, panel_look(draw.s, -1, 0))
	link(draw)
	watch(draw)
	rule_glints(draw)
	glitch(draw)
}

// ROW: the panel stays as it rests — part of the room scan mode is entered and left over — under
// the reconstruction view.
function reconstructing(draw: ThemeDraw): void {
	idle(draw, panel_look(draw.s, -1, 0))
	stamp(draw)
}

// The board while no notice plays: a lane's reconstruction over a line's analysis, else at rest.
function board(draw: ThemeDraw): void {
	if (is_stamping(draw.s)) reconstructing(draw)
	else if (is_analyzing(draw.s)) analyzing(draw)
	else resting(draw)
}

// To the peak: the world grey from the freeze (video v9C24l-zNEs, 197.50 s), the wall over it from
// its cut-in, `built` ticks on.
function to_peak(draw: ThemeDraw, built: number): void {
	if (built < 0) freeze(draw, built)
	else build(draw, built)
}

// NOTICE `age` ticks old, in its four acts: the order's prompt in the header; the wall building
// over the frozen board; the peak; the afterglow. The header's blocks are drawn over the wall.
function notice_acts(draw: ThemeDraw, age: number): void {
	const kept = open(draw, age)
	const built = age - WALL.from

	idle(draw, panel_look(draw.s, age, hits_passed(built)))
	if (age < PEAK_TICKS) to_peak(draw, built)
	if (age >= PEAK_TICKS) after(draw, age - PEAK_TICKS)
	close(draw, age, kept)
}

function rk800(draw: ThemeDraw): void {
	const { grid, s } = draw
	const age = wall_age(s)
	const held = age < 0 ? held_since(draw) : undefined

	if (held !== undefined) still_rings(draw, held)
	leds(draw)
	rule_inks(draw)
	if (age < 0) board(draw)
	else notice_acts(draw, age)
	notice_trace(grid, s, RGB.red)
	level(draw, age)
	note(draw)
}

// The wash behind every cell: the night; the wall's red through a NOTICE's build, worked out a column
// at a time by `wash`; the scan band's faint blue on the idle board.
function background(layout: ThemeLayout, at: Point, state: ThemeState, wash: WallWash): string {
	const age = wall_age(state)

	if (age >= 0) return wash(at.x, age, state.notice.lapse)
	if (is_playing(state)) return RGB.night
	const tint = scan_tint(layout, at.y, state.time)

	return tint > 0 ? mix(RGB.night, RGB.blue, tint * SCAN.tint) : RGB.night
}

function theme(api: ThemeApi): ThemeModule {
	const wash = wall_washes(api.layout)

	return {
		name: 'RK800',
		board: MODEL.board,
		spinner: SPINNER,
		colons: true,
		notes: theme_notes,
		colors: theme_colors,
		background: (x, y, _, state) => background(api.layout, { x, y }, state, wash),
		opening: run_board_theme_rk800_opening.opening_of(api),
		ending: run_board_theme_rk800_ending.ending_of(api),
		draw: (grid, state, tick) => {
			rk800({ api, grid, s: state, tick })
		},
		playing: is_playing,
		moving: run_board_theme_rk800_moving.moving_of(api),
	}
}

const run_board_theme_rk800 = { theme }

export { run_board_theme_rk800 }
