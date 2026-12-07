import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Grid, Point } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { Area } from './run-board-theme-skynet-circuit'
import { run_board_theme_skynet_glyphs } from './run-board-theme-skynet-glyphs'

// The reboot's words inside the orange panel (`run-board-theme-skynet-reroute.ts`): REROUTE, then
// ALTERNATE POWER, typed with the square after the last letter. The film sets them small under the
// panel (YouTube D8kezWRetKA from 9.2 s); the user asked for them larger and in the panel, near the
// screen's middle. The face, largest first, as the panel allows: the large letters on one line,
// ALTERNATE / POWER on two, plain capitals letter-spaced, plain capitals.

const { code_points, put } = run_board_theme_host_grid
const { BIG_CURSOR, GAP, GLYPH_ROWS, big_rows, big_width } = run_board_theme_skynet_glyphs

// The route's rows kept above the words, and the columns kept clear at each side.
const ROUTE_MIN = 6
const MARGIN = 1
const SIDES = 2
const HALF = 2
const CURSOR_W = code_points(BIG_CURSOR[0]).length
// Rows between the words and a panel edge: a clear row and the edge's row of tiny text.
const EDGE = 2
// Rows from the panel's top to the words' first: the top's row of tiny text, the route, a clear row.
const ABOVE = ROUTE_MIN + EDGE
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
	return face.is_spaced ? code_points(text).join(' ') : text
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
	const room = panel.w - MARGIN * SIDES - cursor_room(face)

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
	const highest = panel.y + panel.h - EDGE - rows

	if (lowest > highest) return undefined

	return clamp(Math.floor(words.screen_h / HALF) - Math.floor(rows / HALF), lowest, highest)
}

// Where `face` sets the words in the panel, or undefined where it does not hold them.
function band_in(
	face: Face,
	panel: Area,
	screen_h: number,
	words: ReadonlyArray<string>,
): Band | undefined {
	if (!fits_across(face, panel, words)) return undefined
	const last = words.at(-1) ?? ''
	const top = top_of(face, panel, { last, screen_h })

	return top === undefined
		? undefined
		: { ...face, top, rows: rows_of(face, lines_of(last, face).length) }
}

// The largest face the panel holds both words in; plain capitals on the middle row else.
function band_of(panel: Area, screen_h: number, words: ReadonlyArray<string>): Band {
	for (const face of FACES) {
		const band = band_in(face, panel, screen_h, words)

		if (band) return band
	}

	const top = clamp(Math.floor(screen_h / HALF), panel.y + 1, panel.y + panel.h - EDGE)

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

// Where the words stand: the panel and the band in it.
interface Place {
	panel: Area
	band: Band
}

// One line of the word: its letters typed so far and where it starts.
interface LinePlace {
	part: string
	at: Point
}

// Line `index`, centred on its own whole width.
function line_at(place: Place, line: string, index: number): Point {
	const { band, panel } = place

	return {
		x: panel.x + Math.floor((panel.w - width_of(line, band)) / HALF),
		y: band.top + index * line_pitch(band),
	}
}

// The word's lines, each typed up to `letters` (a line's end counts one letter, as the space does).
function line_places(place: Place, typing: Typing): Array<LinePlace> {
	const places: Array<LinePlace> = []
	let left = typing.letters

	for (const [index, line] of lines_of(typing.word, place.band).entries()) {
		places.push({ part: line.slice(0, Math.max(0, left)), at: line_at(place, line, index) })
		left -= line.length + 1
	}

	return places
}

// The square after the last letter typed (`square_gap` off), or at the first line's start before any.
function cursor_of(place: Place, places: ReadonlyArray<LinePlace>, gap: number): Point {
	const last = places.findLast((line, index) => index === 0 || line.part !== '')

	if (!last) return { x: place.panel.x, y: place.band.top }
	const lead = last.part === '' ? 0 : gap

	return { x: last.at.x + width_of(last.part, place.band) + lead, y: last.at.y }
}

// The word's lines typed up to `letters`, and the square after them.
function draw_words(
	grid: Grid,
	place: Place,
	typing: Typing,
	styles: readonly [string, string],
): void {
	const { band } = place
	const places = line_places(place, typing)

	if (typing.is_text_on) {
		for (const line of places) {
			put_text(grid, line.at, { shown: shown_text(line.part, band), band }, styles[0])
		}
	}

	if (!typing.is_cursor_on) return
	put_cursor(grid, cursor_of(place, places, square_gap(band, typing)), band, styles[1])
}

const run_board_theme_skynet_words = { band_of, draw_words }

export type { Band, Typing }
export { run_board_theme_skynet_words }
