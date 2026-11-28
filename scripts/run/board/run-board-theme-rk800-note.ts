import type { ThemeDraw } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Channel, Grid, Point, ThemeState } from './run-board-theme-host-types'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'

// The rk800 theme's small notices, the corner notices the game shows most: one line on the
// THROUGHPUT rule, left of the level, fading in over a few ticks, held two seconds, fading out. The
// theme keeps nothing between frames, so each is read off the state of the tick:
// - `SOFTWARE INSTABILITY ∧` (pale chevron after the words) over a NOTICE's last ticks and on past
//   its end, as the game shows it once a decisive moment is settled (video JASyd9kQqnM, 1442 s);
//   and, with no event playing, for its length in every `NOTE.every` ticks while the board's level
//   stands above calm — the moment the level rose is not in the state;
// - `▣ PATH UNLOCKED` from the tick a ROW has typed;
// - `◇ ANALYSIS COMPLETE` from the tick a PROGRESS has typed.

const { code_points, put } = run_board_theme_host_grid
const { NOTICE_END } = run_board_theme_host_state
const { RGB, STRESS } = run_board_theme_rk800_data
const PAIR = 2
const { bold, ink, mix } = run_board_theme_rk800_parts
const { NOTE } = run_board_theme_rk800_tables

const NOTE_TICKS = NOTE.fade + NOTE.hold + NOTE.fade
// The falling notice starts this many ticks after a NOTICE's peak.
const FALL_FROM = NOTICE_END - NOTE.fall_lead

// A notice `age` ticks old: its sign in its own color and its words.
interface Note {
	age: number
	sign: string
	color: string
	words: string
	is_trailing?: boolean
}

function is_showing(age: number): boolean {
	return age >= 0 && age < NOTE_TICKS
}

// The ticks since `typed` finished; -1 while it types or before any.
function ended(typed: Channel): number {
	return typed.index >= 0 && !typed.is_typing ? typed.cooled : -1
}

// A NOTICE's notice, once what it raised is settled — over its last ticks and on past its end — as
// the game shows it after a decisive moment (video JASyd9kQqnM, 1442 s): the words, SOFTWARE thin
// and INSTABILITY bold, then a pale chevron at their right.
function notice_note(state: ThemeState): Note {
	const age = ended(state.notice) - FALL_FROM

	return { age, sign: NOTE.up, color: RGB.cyan, words: NOTE.words, is_trailing: true }
}

// The rise again while the board's level stands above calm, on its period.
function level_note(state: ThemeState): Note {
	const { level } = state.event
	const is_raised = level !== undefined && level < STRESS.calm
	const age = is_raised ? state.tick % NOTE.every : -1

	return { age, sign: NOTE.up, color: RGB.cyan, words: NOTE.words, is_trailing: true }
}

// The notice of the tick, the rarer event's first; none while none shows.
function note_of(state: ThemeState): Note | undefined {
	const notes: Array<Note> = [
		notice_note(state),
		{ age: ended(state.row), sign: NOTE.path_sign, color: RGB.blue, words: NOTE.path },
		{ age: ended(state.progress), sign: NOTE.done_sign, color: RGB.cyan, words: NOTE.done },
		level_note(state),
	]

	return notes.find(({ age }) => is_showing(age))
}

// How much of a notice shows `age` ticks in: up over the fade, whole through the hold, down again.
function shown(age: number): number {
	return Math.min(1, (age + 1) / NOTE.fade, (NOTE_TICKS - age) / NOTE.fade)
}

// The cells a notice takes beside its words: a blank at each end, its sign and the blank beside it.
const SIGN_ROOM = 4

// A notice at `at`: its sign before its words, or after them with their last word bold.
function lay(grid: Grid, at: Point, found: Note): void {
	const share = shown(found.age)
	const { words, sign, is_trailing = false } = found
	const text = is_trailing ? ` ${words} ${sign} ` : ` ${sign} ${words} `
	const sign_x = at.x + (is_trailing ? code_points(words).length + PAIR : 1)
	const last = words.lastIndexOf(' ') + 1

	put(grid, at, text, ink(mix(RGB.night, RGB.text, share)))
	put(grid, { y: at.y, x: sign_x }, sign, bold(mix(RGB.night, found.color, share)))
	if (!is_trailing) return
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
	const found = note_of(s)
	const { level_spot } = api.layout

	if (!found) return
	const x = level_spot.x - NOTE.gap - code_points(found.words).length - SIGN_ROOM

	if (x >= NOTE.min_x) lay(grid, { y: level_spot.y, x }, found)
}

const run_board_theme_rk800_note = { note }

export { run_board_theme_rk800_note }
