import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import type { Point } from './run-board-theme-host-types'
import { run_board_theme_rk800_clues } from './run-board-theme-rk800-clues'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's reconstruction view over its timeline: what the game lays on the scene as each
// of the reconstruction's two clues is looked for and confirmed — a pin, then a caption.
//
// Source (video JASyd9kQqnM, The Hostage):
// - the tutorial's two lines at the upper right, some words bold: REWIND TO SEARCH FOR A NEW CLUE
//   (361 to 364 s), USE THE RIGHT STICK TO MOVE THE CAMERA (229 to 236 s, 364 to 367 s) — the
//   panel shows them; USE L2 OR R2 TO REVIEW THE RECONSTRUCTION (226 to 228 s) is left out;
// - a clue's pin, anchored on the clue while the head is near the track's yellow stretch: a square
//   of corner brackets round an outlined triangle, a small inverted triangle in the gap of its top
//   edge (229.3 to 231 s, 360 s);
// - the clue confirmed: the pin goes and a caption stands where it was — an unlocked padlock left
//   of white words, the key ones bold, a small solid blue dot beside them (233 to 235 s);
// - the next clue's caption at the upper left, a small blue time under it and a thin line across
//   the screen at its level (361 to 364 s);
// - small blue dots drifting over the scene (363 s, 370 s).
// Mapping: the first clue's caption is the one place the lane's own data stands in the area — its
// number over its clue card's words (`run-board-theme-rk800-clues.ts`); a caption's time is the
// timeline's own code at the cell its clue was confirmed on.
// Left out: the controller's line-art under the tutorial — five rows of it do not fit the area.
// Chosen: the pin's glyphs and how near the head brings it up; the captions' words, mark and dot
// glyphs and places — the first at the right, where its pin stood, the second at the upper left —
// and the dots' count, places and pace (their direction was not measured).

const { BLANK, PAIR, put_in } = run_board_theme_draw
const { lane_card } = run_board_theme_rk800_clues
const { PANEL, RGB, STAMP, TIMELINE } = run_board_theme_rk800_data
const { bold, ink, mix, on } = run_board_theme_rk800_parts
const { EVENTS, is_confirming, stop_cell, time_code } = run_board_theme_rk800_scrub

// A run of words in one weight, a line of them, and a tutorial's lines.
type Run = readonly [text: string, is_bold: boolean]
type Line = ReadonlyArray<Run>
type Hint = ReadonlyArray<Line>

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

// The ticks after the first clue's confirmation its stamp sounds
// (`run-board-sound-palettes-rk800.ts`).
const FACT = { lag: 10 }
// A clue's pin on the area's first rows: its rows, the cells of the track from its clue's stop
// within which the head brings it up, and the rows under it the timeline keeps.
const PIN = { rows: ['┏━ ▼ ━┓', '┃  △  ┃', '┗━   ━┛'], near: 6, kept: 3 }
const PIN_W = PIN.rows[0]?.length ?? 0
const PIN_INKS = { open: bold(RGB.white), flash: on(RGB.white, RGB.blue) }
const DOTS = { count: 3, pace: 6, step_x: 23, step_y: 2, rows_kept: 3 }
// A caption: its mark and dot, its rule's glyph and how far the rule's ink is taken to the night,
// and the fewest cells of rule that must lie between two captions for the right one to stand.
const CAPTION = { mark: '▣', dot: '●', rule: '─', dim: 0.4, least: 4 }
const CAPTION_RULE = ink(mix(RGB.steel, RGB.night, CAPTION.dim))
const CAPTION_INK = ink(RGB.blue)
// The cells from a caption's mark to its words.
const TEXT_IN = STAMP.text_x - STAMP.chip_x

// A caption: its mark's column, its lines and its time.
interface Caption {
	x: number
	lines: ReadonlyArray<Line>
	code: string
}

// The second clue's: A NEW LANE over JOINED THE RUN.
const JOINED: ReadonlyArray<Line> = [
	[[STAMP.lead, false]],
	[
		[STAMP.bold, true],
		[` ${STAMP.thin}`, false],
	],
]

function line_width(line: Line): number {
	return line.reduce((sum, [text]) => sum + text.length, 0)
}

// A line's words from `at` on, each in its weight.
function runs_at(pane: Pane, at: Point, line: Line): void {
	let { x } = at

	for (const [text, is_bold] of line) {
		put_in(pane, { x, y: at.y }, text, is_bold ? bold(RGB.white) : ink(RGB.soft))
		x += text.length
	}
}

// The tutorial's lines, flush right from row `y` down.
function hint(pane: Pane, at: { right: number; y: number }, lines: Hint): void {
	for (const [index, line] of lines.entries()) {
		runs_at(pane, { x: at.right - line_width(line), y: at.y + index }, line)
	}
}

// The clue whose pin stands: the one confirmed on this tick, or the one still open once the head
// is within `PIN.near` cells of its stop.
function pinned(scrub: Scrub): number | undefined {
	const open = scrub.confirmed

	if (is_confirming(scrub, open - 1)) return open - 1
	if (open >= EVENTS) return undefined

	return Math.abs(scrub.head - stop_cell(open, scrub.width)) <= PIN.near ? open : undefined
}

// The pin's first column: centred over its clue's stop on the track, kept a cell inside the
// pane; none where the pane has no room for the whole pin over the timeline.
function pin_x(scrub: Scrub, event: number): number | undefined {
	const { w, h } = scrub.pane.box
	const most = w - PIN_W - PAIR

	if (h < PIN.rows.length + PIN.kept || most < 1) return undefined
	const x = TIMELINE.track_x + stop_cell(event, scrub.width) - Math.floor(PIN_W / PAIR)

	return Math.min(Math.max(1, x), most)
}

// The pin's rows at column `x` in `style`: whole on cells it clears first, with one each side —
// so a caption's rule stops short of it.
function pin_at(pane: Pane, x: number, style: string): void {
	for (const [y, row] of PIN.rows.entries()) {
		put_in(pane, { x: x - 1, y }, ' '.repeat(PIN_W + PAIR), BLANK[1])
		put_in(pane, { x, y }, row, style)
	}
}

// The pin over its clue's stretch, flashing on the tick its clue is confirmed, after which it is
// gone.
function pin(scrub: Scrub): void {
	const event = pinned(scrub)

	if (event === undefined) return
	const x = pin_x(scrub, event)
	const style = is_confirming(scrub, event) ? PIN_INKS.flash : PIN_INKS.open

	if (x !== undefined) pin_at(scrub.pane, x, style)
}

// The cells a caption takes: from its mark to the end of its widest line, its first line counted
// with the dot after it.
function caption_width(lines: ReadonlyArray<Line>): number {
	const [first = []] = lines

	return TEXT_IN + Math.max(line_width(first) + PAIR, ...lines.map((line) => line_width(line)))
}

// The column past a caption's first line and its dot: where its rule may start.
function first_end(shown: Caption): number {
	return shown.x + TEXT_IN + line_width(shown.lines[0] ?? []) + PAIR
}

// The timeline's code at the cell clue `event` is confirmed on.
function code_at(scrub: Scrub, event: number): string {
	return time_code({ ...scrub, head: stop_cell(event, scrub.width) })
}

// Whether clue `event`'s caption stands: from the tick after its confirmation.
function has_stood(scrub: Scrub, event: number): boolean {
	return event < scrub.confirmed && !is_confirming(scrub, event)
}

// The first clue's caption, at the area's right end where its pin stood: the lane's number, bold,
// and its clue card's words. None for a row that gives no number, or where the area is too narrow
// for it beside the second clue's.
function lane_caption(scrub: Scrub): Caption | undefined {
	const card = lane_card(scrub.cards)

	if (card === undefined || !has_stood(scrub, 0)) return undefined
	const lines: ReadonlyArray<Line> = [
		[
			[card.title, true],
			[` ${card.line}`, false],
		],
	]
	const x = scrub.pane.box.w - 1 - caption_width(lines)
	const room = x - 1 - (STAMP.chip_x + caption_width(JOINED))

	return room < CAPTION.least ? undefined : { x, lines, code: code_at(scrub, 0) }
}

// The second clue's caption, at the upper left.
function joined_caption(scrub: Scrub): Caption | undefined {
	if (!has_stood(scrub, 1)) return undefined

	return { x: STAMP.chip_x, lines: JOINED, code: code_at(scrub, 1) }
}

// A caption, whole at once on cells it clears first, with one each side: its mark, its lines, the
// dot after its first line and its time under its last.
function caption(pane: Pane, shown: Caption): void {
	const { x, lines, code } = shown
	const blank = ' '.repeat(caption_width(lines) + PAIR)

	for (let y = 0; y <= lines.length; y++) put_in(pane, { x: x - 1, y }, blank, BLANK[1])
	for (const [y, line] of lines.entries()) runs_at(pane, { x: x + TEXT_IN, y }, line)

	put_in(pane, { x, y: 0 }, CAPTION.mark, bold(RGB.blue))
	put_in(pane, { x: first_end(shown) - 1, y: 0 }, CAPTION.dot, CAPTION_INK)
	put_in(pane, { x: x + TEXT_IN, y: lines.length }, code, CAPTION_INK)
}

// The thin rule at the captions' level, across the cells they leave: from the area's left or the
// left caption's first line, to the right caption or the area's right.
function rule(scrub: Scrub, left: Caption | undefined, right: Caption | undefined): void {
	const { pane } = scrub
	const from = left === undefined ? 1 : first_end(left) + 1
	const until = right === undefined ? pane.box.w - 1 : right.x - 1

	put_in(pane, { x: from, y: 0 }, CAPTION.rule.repeat(Math.max(0, until - from)), CAPTION_RULE)
}

// The captions standing and the rule between them; none before the first clue is confirmed.
function captions(scrub: Scrub): void {
	const [left, right] = [joined_caption(scrub), lane_caption(scrub)]
	const standing = [left, right].filter((each) => each !== undefined)

	for (const each of standing) caption(scrub.pane, each)

	if (standing.length > 0) rule(scrub, left, right)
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

// The view's own parts over the grid: the captions of the clues confirmed and their rule, then the
// pin, which breaks the rule where it stands; a pane a row short keeps the pin alone.
function overlay(scrub: Scrub): void {
	if (scrub.pane.box.h >= PANEL.rows) captions(scrub)
	pin(scrub)
}

const run_board_theme_rk800_guide = { FACT, HINTS, PIN, dots, hint, overlay, pinned }

export { run_board_theme_rk800_guide }
export type { Hint }
