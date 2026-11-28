import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import { run_board_theme_rk800_clues } from './run-board-theme-rk800-clues'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_mesh } from './run-board-theme-rk800-mesh'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import type { Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's reconstruction view over its figure and its timeline: what the game lays on
// the scene while a clue of the reconstruction is looked for and confirmed.
//
// Source (video JASyd9kQqnM, The Hostage):
// - the tutorial's two lines at the upper right, some words bold: USE L2 OR R2 TO REVIEW THE
//   RECONSTRUCTION (226 to 228 s), REWIND TO SEARCH FOR A NEW CLUE (361 to 364 s), USE THE RIGHT
//   STICK TO MOVE THE CAMERA (229 to 236 s, 364 to 367 s);
// - a clue's marker over the figure while the head stands on its stretch — a small triangle over a
//   bracketed △ — turning into a blue plate as the clue is confirmed (229.3 to 230.7 s, 367 to
//   369 s);
// - the confirmed clue's card at the upper left, a lock beside two lines in two weights (232.5 to
//   236 s; 361 s);
// - small blue dots drifting over the scene (363 s, 370 s).
// Left out: the controller's line-art under the tutorial — five rows of it do not fit the area.
// Chosen: the card's words, the lock's glyph, the ticks the blue plate stays, the card's delay, and
// the dots' count, places and pace (their direction was not measured).

const { PAIR, put_in } = run_board_theme_draw
const { MOMENTS } = run_board_theme_rk800_clues
const { PANEL, RGB, STAMP } = run_board_theme_rk800_data
const { fields_in, mesh_rows } = run_board_theme_rk800_mesh
const { bold, ink, on } = run_board_theme_rk800_parts

// A tutorial line: a run of words, the bold ones marked.
type Run = readonly [text: string, is_bold: boolean]
type Hint = ReadonlyArray<ReadonlyArray<Run>>

const HINTS: Record<'review' | 'rewind' | 'camera', Hint> = {
	review: [
		[
			['USE ', false],
			['L2', true],
			[' OR ', false],
			['R2', true],
			[' TO REVIEW', false],
		],
		[['THE RECONSTRUCTION', true]],
	],
	rewind: [
		[
			['REWIND', true],
			[' TO SEARCH', false],
		],
		[
			['FOR A ', false],
			['NEW CLUE', true],
		],
	],
	camera: [
		[
			['USE THE ', false],
			['RIGHT STICK', true],
		],
		[
			['TO ', false],
			['MOVE', true],
			[' THE CAMERA', false],
		],
	],
}

const MARKER = { hold: 12, over: '▾', open: '[△]', held: ' △ ' }
const FACT = { lag: 10, lock: '▣', lock_x: 1 }
const DOTS = { count: 3, pace: 6, step_x: 23, step_y: 2, rows_kept: 3 }

// A clue's marker: which of the reconstruction's clues, and whether it is confirmed.
interface Marker {
	event: number
	is_blue: boolean
}

// One line of the tutorial, ending at column `right`, each word in its weight.
function hint_line(pane: Pane, at: { right: number; y: number }, line: ReadonlyArray<Run>): void {
	let x = at.right - line.reduce((sum, [text]) => sum + text.length, 0)

	for (const [text, is_bold] of line) {
		put_in(pane, { x, y: at.y }, text, is_bold ? bold(RGB.white) : ink(RGB.soft))
		x += text.length
	}
}

// The tutorial's lines, flush right from row `y` down.
function hint(pane: Pane, at: { right: number; y: number }, lines: Hint): void {
	for (const [index, line] of lines.entries()) hint_line(pane, { ...at, y: at.y + index }, line)
}

// The clue the head waits on: 0 at the track's end, 1 at its start, -1 while it moves.
function waiting_on(scrub: Scrub): number {
	if (scrub.is_done || scrub.share < MOMENTS.analysed) return -1
	if (scrub.share < MOMENTS.first) return 0

	return scrub.share >= MOMENTS.back ? 1 : -1
}

// The marker to show: the clue just confirmed, blue, or the one the head waits on.
function marker_of(scrub: Scrub): Marker | undefined {
	if (scrub.confirmed > 0 && scrub.since < MARKER.hold) {
		return { event: scrub.confirmed - 1, is_blue: true }
	}

	const event = waiting_on(scrub)

	return event < 0 ? undefined : { event, is_blue: false }
}

// The marker over the figure: over its last field for the clue at the track's end, over its first
// for the one at the track's start.
function marker_x(scrub: Scrub, event: number): number | undefined {
	const fields = fields_in(scrub)
	const field = event === 0 ? fields.at(-1) : fields[0]

	return field === undefined ? undefined : field.x + Math.floor(field.w / PAIR) - 1
}

// The marker's plate and its style: open while the head waits, a blue plate once confirmed.
const MARKER_LOOK = {
	open: [MARKER.open, bold(RGB.white)],
	held: [MARKER.held, on(RGB.white, RGB.blue)],
} as const

function marker(scrub: Scrub): void {
	const found = marker_of(scrub)
	const x = found === undefined ? undefined : marker_x(scrub, found.event)

	if (found === undefined || x === undefined) return
	const y = mesh_rows(scrub.pane)[0] - 1

	put_in(scrub.pane, { x: x + 1, y: y - 1 }, MARKER.over, ink(RGB.white))
	put_in(scrub.pane, { x, y }, ...(found.is_blue ? MARKER_LOOK.held : MARKER_LOOK.open))
}

// The confirmed clue's card as far as it has typed: `shown` letters across its two lines.
function fact_lines(pane: Pane, shown: number): void {
	const x = STAMP.text_x

	put_in(pane, { x: FACT.lock_x, y: 0 }, FACT.lock, bold(RGB.blue))
	put_in(pane, { x, y: 0 }, STAMP.lead.slice(0, shown), ink(RGB.soft))
	put_in(
		pane,
		{ x, y: 1 },
		STAMP.bold.slice(0, Math.max(0, shown - STAMP.bold_after)),
		bold(RGB.white),
	)
	put_in(
		pane,
		{ x: STAMP.thin_x, y: 1 },
		STAMP.thin.slice(0, Math.max(0, shown - STAMP.thin_after)),
		ink(RGB.soft),
	)
}

// The card of the clue confirmed first, typed two letters a tick a moment after its marker turned.
function fact(scrub: Scrub): void {
	const age = scrub.is_done ? Infinity : scrub.since - FACT.lag

	if (scrub.confirmed > 0 && age >= 0) fact_lines(scrub.pane, age * STAMP.pace)
}

// The blue dots, drawn first: each drifts a cell left every `pace` ticks over the rows above the
// timeline.
function dots(scrub: Scrub, tick: number): void {
	const { w, h } = scrub.pane.box
	const rows = Math.max(1, h - DOTS.rows_kept)
	const drift = Math.floor(tick / DOTS.pace)

	for (let index = 0; index < DOTS.count; index++) {
		const x = (((index + 1) * DOTS.step_x - drift) % w) + w
		const y = (index * DOTS.step_y) % rows

		put_in(scrub.pane, { x: x % w, y }, '·', ink(RGB.blue))
	}
}

// The view's own parts over the figure: the tutorial while the head plays on, the confirmed clue's
// card and the marker; a pane a row short keeps the marker alone.
function overlay(scrub: Scrub): void {
	const { pane, share } = scrub
	const is_tall = pane.box.h >= PANEL.rows

	if (is_tall && share < MOMENTS.analysed) hint(pane, { right: pane.box.w - 1, y: 0 }, HINTS.review)
	if (is_tall) fact(scrub)
	marker(scrub)
}

const run_board_theme_rk800_guide = { FACT, HINTS, MARKER, dots, hint, marker_of, overlay }

export { run_board_theme_rk800_guide }
export type { Hint }
