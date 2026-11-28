import type { ThemeDraw } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Channel, Grid, Point } from './run-board-theme-host-types'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'

// The rk800 theme's small notice: `SOFTWARE INSTABILITY ∧` — SOFTWARE thin, INSTABILITY bold, a
// pale chevron after the words — on the THROUGHPUT rule, left of the level, fading in over a few
// ticks, held two seconds, fading out. It shows once, over a NOTICE's last ticks and on past its
// end, as the game shows it once a decisive moment is settled (video JASyd9kQqnM, 1442 s); the
// theme keeps nothing between frames, so it is read off the state of the tick.

const { code_points, put } = run_board_theme_host_grid
const { NOTICE_END } = run_board_theme_host_state
const { RGB } = run_board_theme_rk800_data
const PAIR = 2
const { bold, ink, mix } = run_board_theme_rk800_parts
const { NOTE } = run_board_theme_rk800_tables

const NOTE_TICKS = NOTE.fade + NOTE.hold + NOTE.fade
// The falling notice starts this many ticks after a NOTICE's peak.
const FALL_FROM = NOTICE_END - NOTE.fall_lead

// The ticks since `typed` finished; -1 while it types or before any.
function ended(typed: Channel): number {
	return typed.index >= 0 && !typed.is_typing ? typed.cooled : -1
}

// How much of the notice shows `age` ticks in: up over the fade, whole through the hold, down again.
function shown(age: number): number {
	return Math.min(1, (age + 1) / NOTE.fade, (NOTE_TICKS - age) / NOTE.fade)
}

// The cells the notice takes beside its words: a blank at each end, its sign and the blank beside it.
const SIGN_ROOM = 4

// The notice at `at`, `age` ticks old: its words, the last bold, and the chevron after them.
function lay(grid: Grid, at: Point, age: number): void {
	const share = shown(age)
	const { words } = NOTE
	const sign_x = at.x + code_points(words).length + PAIR
	const last = words.lastIndexOf(' ') + 1

	put(grid, at, ` ${words} ${NOTE.up} `, ink(mix(RGB.night, RGB.text, share)))
	put(grid, { y: at.y, x: sign_x }, NOTE.up, bold(mix(RGB.night, RGB.cyan, share)))
	put(
		grid,
		{ y: at.y, x: at.x + 1 + last },
		words.slice(last),
		bold(mix(RGB.night, RGB.white, share)),
	)
}

// The notice on the THROUGHPUT rule, a cell clear of the level; given up where the rule is too short.
function note(draw: ThemeDraw): void {
	const { api, grid, s } = draw
	const age = ended(s.notice) - FALL_FROM
	const { level_spot } = api.layout
	const x = level_spot.x - NOTE.gap - code_points(NOTE.words).length - SIGN_ROOM

	if (age >= 0 && age < NOTE_TICKS && x >= NOTE.min_x) lay(grid, { y: level_spot.y, x }, age)
}

const run_board_theme_rk800_note = { note }

export { run_board_theme_rk800_note }
