import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Grid, Point } from './run-board-theme-host-types'
import type { Area } from './run-board-theme-skynet-circuit'
import { run_board_theme_skynet_glyphs } from './run-board-theme-skynet-glyphs'

// The reboot's words inside the orange panel (`run-board-theme-skynet-reroute.ts`): REROUTE, then
// ALTERNATE POWER, typed with the square after the last letter. The film sets them small under the
// panel (YouTube D8kezWRetKA from 9.2 s); the user asked for them larger and in the panel, near the
// screen's middle. The face, largest first, as the panel allows: the large letters on one line,
// ALTERNATE / POWER on two, plain capitals letter-spaced, plain capitals.

const { put } = run_board_theme_host_grid
const { BIG_CURSOR, GAP, GLYPH_ROWS, big_rows, big_width } = run_board_theme_skynet_glyphs

// The route's rows kept above the words, and the columns kept clear at each side.
const ROUTE_MIN = 6
const MARGIN = 1
const CURSOR_W = [...BIG_CURSOR[0]].length
// Rows from the panel's top to the words' first: the top's row of tiny text, the route, a clear row.
const ABOVE = ROUTE_MIN + 2
// Rows from the words' last to the panel's bottom: a clear row, the bottom's row of tiny text.
const BELOW = 2
const PLAIN_CURSOR = '█'

interface Face {
	is_big: boolean
	is_split: boolean
	is_spaced: boolean
}

// Where the words stand: their face, their first row and the rows they take.
interface Band extends Face {
	top: number
	rows: number
}

const FACES: ReadonlyArray<Face> = [
	{ is_big: true, is_split: false, is_spaced: false },
	{ is_big: true, is_split: true, is_spaced: false },
	{ is_big: false, is_split: false, is_spaced: true },
]
const PLAIN: Face = { is_big: false, is_split: false, is_spaced: false }

function shown_text(text: string, face: Face): string {
	return face.is_spaced ? [...text].join(' ') : text
}

function lines_of(word: string, face: Face): Array<string> {
	return face.is_split ? word.split(' ') : [word]
}

function width_of(text: string, face: Face): number {
	const shown = shown_text(text, face)

	return face.is_big ? big_width(shown) : shown.length
}

function line_pitch(face: Face): number {
	return face.is_big ? GLYPH_ROWS + 1 : 1
}

function rows_of(face: Face, lines: number): number {
	return lines * line_pitch(face) - (face.is_big ? 1 : 0)
}

function cursor_room(face: Face): number {
	return GAP + (face.is_big ? CURSOR_W : 1)
}

function fits_across(face: Face, panel: Area, words: ReadonlyArray<string>): boolean {
	const room = panel.w - MARGIN * 2 - cursor_room(face)

	return words.flatMap((word) => lines_of(word, face)).every((line) => width_of(line, face) <= room)
}

function clamp(value: number, low: number, high: number): number {
	return Math.min(high, Math.max(low, value))
}

// The words' first row, centred on the screen's middle as near as the route above them allows.
function top_of(
	face: Face,
	panel: Area,
	words: { last: string; screen_h: number },
): number | undefined {
	const rows = rows_of(face, lines_of(words.last, face).length)
	const lowest = panel.y + ABOVE
	const highest = panel.y + panel.h - BELOW - rows

	if (lowest > highest) return undefined

	return clamp(Math.floor(words.screen_h / 2) - Math.floor(rows / 2), lowest, highest)
}

// The largest face the panel holds both words in; plain capitals on the middle row else.
function band_of(panel: Area, screen_h: number, words: ReadonlyArray<string>): Band {
	const last = words.at(-1) ?? ''

	for (const face of FACES) {
		const top = fits_across(face, panel, words)
			? top_of(face, panel, { last, screen_h })
			: undefined

		if (top !== undefined) return { ...face, top, rows: rows_of(face, lines_of(last, face).length) }
	}

	const top = clamp(Math.floor(screen_h / 2), panel.y + 1, panel.y + panel.h - BELOW)

	return { ...PLAIN, top, rows: 1 }
}

function put_text(grid: Grid, at: Point, text: { shown: string; band: Band }, style: string): void {
	const { band, shown } = text

	if (!band.is_big) {
		put(grid, at, shown, style)

		return
	}

	for (const [row, line] of big_rows(shown).entries()) {
		put(grid, { x: at.x, y: at.y + row }, line, style)
	}
}

function put_cursor(grid: Grid, at: Point, band: Band, style: string): void {
	const rows = band.is_big ? BIG_CURSOR : [PLAIN_CURSOR]

	for (const [row, line] of rows.entries()) put(grid, { x: at.x, y: at.y + row }, line, style)
}

// What the words show on a tick: the word, its letters typed, and whether its text and its square
// are lit.
interface Typing {
	word: string
	letters: number
	is_text_on: boolean
	is_cursor_on: boolean
}

// Columns from the typed letters' end to the square: while typing it leads in the next letter's cell
// (the film, 2.250-2.367 s), the word whole it stands one more column off (from 2.433 s, about two
// thirds of a letter's width there).
function square_gap(band: Band, typing: Typing): number {
	const lead = band.is_big || band.is_spaced ? GAP : 0

	return typing.letters >= typing.word.length ? lead + 1 : lead
}

// The word's lines, each centred on its own whole width, typed up to `letters`; the square after the
// last letter (`square_gap`), or at the first line's start before any.
function draw_words(
	grid: Grid,
	place: { panel: Area; band: Band },
	typing: Typing,
	styles: readonly [string, string],
): void {
	const { band, panel } = place
	const gap = square_gap(band, typing)
	let left = typing.letters
	let cursor: Point = { x: panel.x, y: band.top }

	for (const [index, line] of lines_of(typing.word, band).entries()) {
		const part = line.slice(0, Math.max(0, left))
		const at = {
			x: panel.x + Math.floor((panel.w - width_of(line, band)) / 2),
			y: band.top + index * line_pitch(band),
		}

		if (typing.is_text_on) put_text(grid, at, { shown: shown_text(part, band), band }, styles[0])

		if (part !== '' || index === 0) {
			cursor = { x: at.x + width_of(part, band) + (part === '' ? 0 : gap), y: at.y }
		}

		left -= line.length + 1
	}

	if (typing.is_cursor_on) put_cursor(grid, cursor, band, styles[1])
}

const run_board_theme_skynet_words = { band_of, draw_words }

export type { Band, Typing }
export { run_board_theme_skynet_words }
