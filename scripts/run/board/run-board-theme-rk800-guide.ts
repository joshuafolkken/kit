import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import type { Point } from './run-board-theme-host-types'
import { run_board_theme_rk800_clues, type Card } from './run-board-theme-rk800-clues'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_mesh, type Field } from './run-board-theme-rk800-mesh'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's reconstruction view over its figure and its timeline: what the game lays on
// the scene while a clue of the reconstruction is looked for and confirmed.
//
// Source (video JASyd9kQqnM, The Hostage):
// - the tutorial's two lines at the upper right, some words bold: REWIND TO SEARCH FOR A NEW CLUE
//   (361 to 364 s), USE THE RIGHT STICK TO MOVE THE CAMERA (229 to 236 s, 364 to 367 s) — the
//   panel shows them; USE L2 OR R2 TO REVIEW THE RECONSTRUCTION (226 to 228 s) is left out;
// - a clue's marker over the figure while the head stands on its stretch — a small triangle over a
//   bracketed △ — turning into a blue plate as the clue is confirmed (229.3 to 230.7 s, 367 to
//   369 s);
// - the confirmed clue's card at the upper left, a lock beside two lines in two weights (232.5 to
//   236 s; 361 s);
// - a found clue's caption: white words, the key ones bold, a lock left of them (233 to 235 s); at
//   the upper left with a small blue time under it and a thin line across the screen at its level
//   (361 to 364 s). Mapping: each of the lane's clues as its box stands solid — its label thin and
//   its value bold, the words of its card (`run-board-theme-rk800-clues.ts`), over the head's time
//   then;
// - small blue dots drifting over the scene (363 s, 370 s).
// Left out: the controller's line-art under the tutorial — five rows of it do not fit the area.
// Chosen: the card's words, the lock's glyph, the ticks the blue plate stays, the card's delay, and
// the dots' count, places and pace (their direction was not measured).

const { BLANK, PAIR, put_in } = run_board_theme_draw
const { MOMENTS } = run_board_theme_rk800_clues
const { PANEL, RGB, STAMP } = run_board_theme_rk800_data
const { built, fields_in, mesh_rows } = run_board_theme_rk800_mesh
const { bold, ink, mix, on } = run_board_theme_rk800_parts
const { head_cell, time_code } = run_board_theme_rk800_scrub

// A tutorial line: a run of words, the bold ones marked.
type Run = readonly [text: string, is_bold: boolean]
type Hint = ReadonlyArray<ReadonlyArray<Run>>

// The panel's two (`run-board-theme-rk800-recon.ts`); the area shows none.
const HINTS: Record<'rewind' | 'camera', Hint> = {
	rewind: [
		[
			['REWIND', true],
			[' TO SEARCH', false],
		],
		[
			['FOR A ', false],
			['NEW FINDING', true],
		],
	],
	camera: [
		[
			['USE THE ', false],
			['TIMELINE', true],
		],
		[
			['TO ', false],
			['PAN', true],
			[' THE LANE', false],
		],
	],
}

const MARKER = { hold: 12, over: '▾', open: '[△]', held: ' △ ' }
const FACT = { lag: 10, lock: '▣', lock_x: 1 }
const DOTS = { count: 3, pace: 6, step_x: 23, step_y: 2, rows_kept: 3 }
// A clue's caption: the ticks back its typing is counted — more than its longest takes — its
// rule's glyph, and how far the rule's ink is taken to the night.
const CAPTION = { most: 40, rule: '─', dim: 0.4 }
const CAPTION_RULE = ink(mix(RGB.steel, RGB.night, CAPTION.dim))

// A caption's piece: where it stands, its words, the letters typed before it starts, its style.
interface Piece {
	at: Point
	text: string
	after: number
	style: string
}

// The card of the clue confirmed first: A NEW LANE over JOINED THE RUN.
const FACT_PIECES: ReadonlyArray<Piece> = [
	{ at: { x: STAMP.text_x, y: 0 }, text: STAMP.lead, after: 0, style: ink(RGB.soft) },
	{
		at: { x: STAMP.text_x, y: 1 },
		text: STAMP.bold,
		after: STAMP.bold_after,
		style: bold(RGB.white),
	},
	{
		at: { x: STAMP.thin_x, y: 1 },
		text: STAMP.thin,
		after: STAMP.thin_after,
		style: ink(RGB.soft),
	},
]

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

// The cells round a marker with its plate at `at`, cleared: a cell each side of the plate and of
// the small triangle over it, so a rule or a line under it stops short of it.
function clear_round(pane: Pane, at: Point): void {
	const plate = MARKER.open.length

	put_in(pane, { x: at.x, y: at.y - 1 }, ' '.repeat(plate), BLANK[1])
	put_in(pane, { x: at.x - 1, y: at.y }, ' '.repeat(plate + PAIR), BLANK[1])
}

function marker(scrub: Scrub): void {
	const found = marker_of(scrub)
	const x = found === undefined ? undefined : marker_x(scrub, found.event)

	if (found === undefined || x === undefined) return
	const y = mesh_rows(scrub.pane)[0] - 1

	clear_round(scrub.pane, { x, y })
	put_in(scrub.pane, { x: x + 1, y: y - 1 }, MARKER.over, ink(RGB.white))
	put_in(scrub.pane, { x, y }, ...(found.is_blue ? MARKER_LOOK.held : MARKER_LOOK.open))
}

// A caption as far as it has typed — `shown` letters across its pieces — beside its lock. Each
// piece first clears the cells it will take and one each side, so no drifting dot shows in it.
function typed(pane: Pane, shown: number, pieces: ReadonlyArray<Piece>): void {
	for (const { at, text, after, style } of pieces) {
		put_in(pane, { x: at.x - 1, y: at.y }, ' '.repeat(text.length + PAIR), BLANK[1])
		put_in(pane, at, text.slice(0, Math.max(0, shown - after)), style)
	}

	put_in(pane, { x: FACT.lock_x, y: 0 }, FACT.lock, bold(RGB.blue))
}

// The card of the clue confirmed first, typed two letters a tick a moment after its marker turned.
function fact(scrub: Scrub): void {
	const age = scrub.is_done ? Infinity : scrub.since - FACT.lag

	if (scrub.confirmed > 0 && age >= 0) typed(scrub.pane, age * STAMP.pace, FACT_PIECES)
}

// The first cell of the track at which a box stands solid: where the head confirmed its clue.
function confirm_head(field: Field, scrub: Scrub): number {
	const heads = Array.from({ length: scrub.head + 1 }, (_, head) => head)

	return heads.find((head) => built(field, { ...scrub, head }) === PAIR) ?? scrub.head
}

// The head's cell `back` ticks ago, from the share the typing had then: a tick is one letter of
// the scrub's span.
function head_at(scrub: Scrub, back: number): number {
	return head_cell(scrub.share - back / scrub.span, scrub.width)
}

// The ticks since the head came to cell `head`, counted back as far as a caption takes to type.
function ticks_since(scrub: Scrub, head: number): number {
	let ticks = 0

	while (ticks < CAPTION.most && head_at(scrub, ticks + 1) >= head) ticks += 1

	return ticks
}

// The column a caption's words end before: two short of where the marker of the clue at the
// track's end stands, so the words never run under it; the pane's last column where none can.
function caption_end(scrub: Scrub): number {
	return (marker_x(scrub, 0) ?? scrub.pane.box.w) - PAIR
}

// A clue's caption: its card's line thin and its heading bold on the first row — the heading cut
// to end before column `end` — and the head's time at its confirmation under them, in blue.
function clue_pieces(card: Card, code: string, end: number): [Piece, Piece, Piece] {
	const x = STAMP.text_x
	const lead = card.line === '' ? 0 : card.line.length + 1
	const title = card.title.slice(0, Math.max(0, end - x - lead))

	return [
		{ at: { x, y: 0 }, text: card.line, after: 0, style: ink(RGB.soft) },
		{ at: { x: x + lead, y: 0 }, text: title, after: lead, style: bold(RGB.white) },
		{ at: { x, y: 1 }, text: code, after: lead + title.length, style: ink(RGB.blue) },
	]
}

// The thin rule from a caption's end across the area; the marker, drawn after it, breaks it a
// cell each side (`clear_round`).
function caption_rule(scrub: Scrub, from: number): void {
	const { pane } = scrub
	const cells = Math.max(0, pane.box.w - 1 - from)

	put_in(pane, { x: from, y: 0 }, CAPTION.rule.repeat(cells), CAPTION_RULE)
}

// The caption of the clue confirmed latest as the head plays on: of the last box standing solid,
// typed two letters a tick from the tick it stood, the rule drawn whole from where its words end.
function clue_caption(scrub: Scrub): void {
	const field = fields_in(scrub).findLast((each) => built(each, scrub) === PAIR)
	const card = scrub.cards.find((each) => field !== undefined && each.title.startsWith(field.text))

	if (field === undefined || card === undefined) return
	const head = confirm_head(field, scrub)
	const pieces = clue_pieces(card, time_code({ ...scrub, head }), caption_end(scrub))
	const [, value] = pieces

	typed(scrub.pane, ticks_since(scrub, head) * STAMP.pace, pieces)
	caption_rule(scrub, value.at.x + value.text.length + 1)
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

// Whether the head still plays on to the track's end, or waits there: no clue of the
// reconstruction is confirmed and the rewind has not begun.
function is_playing(scrub: Scrub): boolean {
	return !scrub.is_done && scrub.share < MOMENTS.first
}

// The view's own parts over the figure: the latest clue's caption while the head plays on, then
// the confirmed clue's card, and the marker; a pane a row short keeps the marker alone.
function overlay(scrub: Scrub): void {
	const is_tall = scrub.pane.box.h >= PANEL.rows

	if (is_tall && is_playing(scrub)) clue_caption(scrub)
	if (is_tall) fact(scrub)
	marker(scrub)
}

const run_board_theme_rk800_guide = { FACT, HINTS, MARKER, dots, hint, marker_of, overlay }

export { run_board_theme_rk800_guide }
export type { Hint }
