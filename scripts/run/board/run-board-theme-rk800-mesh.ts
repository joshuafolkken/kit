import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_rk800_clues } from './run-board-theme-rk800-clues'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's reconstruction of the lane itself, in the open part of a ROW's area over the
// timeline: the board's own data as the replayed wireframe. The new lane's fields as wireframe
// boxes: a dim dotted shape with its text faint in it, then dashed edges and the text brighter as
// the head crosses a box, then solid edges and the text easing to bold white; the head rewinding
// takes them apart again, and the completion stands them all. The head's place among the boxes is
// `sweep_x`: its travel to its farthest cell is spread over the boxes, so the last one stands solid
// as the head gets there.
//
// Source (video JASyd9kQqnM, The Hostage): the replayed figure, a thin white outline that builds
// and comes apart with the timeline's head, 226 to 237 s and 354 to 372 s.

const { repeated } = run_board_theme_host_grid
const { PAIR, clamped, put_in } = run_board_theme_draw
const { is_title } = run_board_theme_rk800_clues
const { RGB, TIMELINE } = run_board_theme_rk800_data
const { bold, ink, mix } = run_board_theme_rk800_parts
const { far_cell } = run_board_theme_rk800_scrub

// The boxes: the column they start on (right of the confirmed clue's card) and their rows, counted
// up from the pane's last.
const MESH = { left: 22, up: 5 }
// A field's box: the cells its frame adds to its text, the gap to the next, the columns its text
// takes to fade in behind the head.
const FRAME = { pad: 4, gap: 1, fade: 4, least: 2 }
const DOTS = ink(RGB.steel)

// A box's styles: its text and its edges.
interface ClueInks {
	title: string
	line: string
}

const BRIGHT: ClueInks = { title: bold(RGB.white), line: ink(RGB.soft) }
// How far a box not yet solid is taken to the night: the outline (the dots' ink) and the text
// (white) of one the head has not reached, and the text of one the head is crossing — so a box's
// text reads faint, then brighter, then bold white.
const FAINT = { line: 0.4, text: 0.7, crossing: 0.35 }
const CROSSING_TEXT = mix(RGB.white, RGB.night, FAINT.crossing)

// A box not yet solid: the glyph of its edges and its styles.
interface Sketch {
	edge: string
	inks: ClueInks
}

const UNBUILT: Sketch = {
	edge: '┈',
	inks: {
		title: ink(mix(RGB.white, RGB.night, FAINT.text)),
		line: ink(mix(RGB.steel, RGB.night, FAINT.line)),
	},
}
const CROSSED: Sketch = { edge: '╌', inks: { title: ink(CROSSING_TEXT), line: DOTS } }

// A field's box in the mesh: its text and its columns; `is_bare` where the box keeps its text's
// width but shows none of it — the title's, whose words stand on the panel's last row alone.
interface Field {
	text: string
	x: number
	w: number
	is_bare: boolean
}

// The boxes' two rows, counted up from the pane's last.
function mesh_rows(pane: Pane): [number, number] {
	const top = pane.box.h - MESH.up

	return [top, top + 1]
}

// The head's column in the pane.
function head_x(scrub: Scrub): number {
	return TIMELINE.track_x + scrub.head
}

// The lane's fields laid side by side in the mesh, each box as wide as its text; a text that would
// run past the area's right edge is cut, and a box with no room is left out.
function fields_in(scrub: Scrub): Array<Field> {
	const limit = scrub.pane.box.w - 1
	const fields: Array<Field> = []
	let x = MESH.left

	for (const card of scrub.cards) {
		const text = card.title.slice(0, Math.max(0, limit - x - FRAME.pad))
		const width = text.length + FRAME.pad

		if (text.length >= FRAME.least) fields.push({ text, x, w: width, is_bare: is_title(card) })
		x += width + FRAME.gap
	}

	return fields
}

// The column past the last box at which its text stands bold: the mesh's end.
function mesh_end(scrub: Scrub): number {
	const last = fields_in(scrub).at(-1)

	return last === undefined ? MESH.left : last.x + last.w + FRAME.fade
}

// The head's place among the boxes: its own column as far as the first box, and from there its
// travel to its farthest cell spread over the boxes where they run on past that cell — so every
// box is passed in turn and the last stands solid, its text bold, as the head gets there.
function sweep_x(scrub: Scrub): number {
	const x = head_x(scrub)
	const reach = Math.max(1, TIMELINE.track_x + far_cell(scrub.width) - MESH.left)
	const stretch = Math.max(1, (mesh_end(scrub) - MESH.left) / reach)

	return x <= MESH.left ? x : Math.round(MESH.left + (x - MESH.left) * stretch)
}

// How far a box is built: 0 its dim dotted shape, 1 dashed as the head crosses it, 2 solid behind the head.
function built(field: Field, scrub: Scrub): number {
	const x = sweep_x(scrub)

	if (scrub.is_done || x >= field.x + field.w) return PAIR

	return x >= field.x ? 1 : 0
}

// The field's text in its box's top edge, easing behind the head from the ink it had while the
// head crossed it to the box's own.
function box_top(scrub: Scrub, field: Field, inks: ClueInks): void {
	const [y] = mesh_rows(scrub.pane)
	const shown = scrub.is_done ? 1 : clamped((sweep_x(scrub) - field.x - field.w) / FRAME.fade)
	const style = shown >= 1 ? inks.title : ink(mix(CROSSING_TEXT, RGB.white, shown))

	put_in(scrub.pane, { x: field.x, y }, `┌${repeated('─', field.w - PAIR)}┐`, inks.line)
	if (!field.is_bare) put_in(scrub.pane, { x: field.x + 1, y }, ` ${field.text} `, style)
}

// A box not yet solid, on both its rows: its corner dots and `edge` between them.
function sketch(scrub: Scrub, field: Field, edge: string, style: string): void {
	const end = field.x + field.w - 1

	for (const y of mesh_rows(scrub.pane)) {
		put_in(scrub.pane, { x: field.x, y }, '·', style)
		put_in(scrub.pane, { x: field.x + 1, y }, edge, style)
		put_in(scrub.pane, { x: end, y }, '·', style)
	}
}

// A box not yet solid — one the head has not reached or has rewound past, dotted and dim, or one
// the head is crossing, dashed: its shape, and its text where it will stand.
function sketched(scrub: Scrub, field: Field, look: Sketch): void {
	const [y] = mesh_rows(scrub.pane)

	sketch(scrub, field, repeated(look.edge, field.w - PAIR), look.inks.line)
	if (!field.is_bare) put_in(scrub.pane, { x: field.x + 1, y }, ` ${field.text} `, look.inks.title)
}

// A box the head is past: solid edges round its text.
function solid(scrub: Scrub, field: Field, inks: ClueInks): void {
	const [, low] = mesh_rows(scrub.pane)

	box_top(scrub, field, inks)
	put_in(scrub.pane, { x: field.x, y: low }, `└${repeated('─', field.w - PAIR)}┘`, inks.line)
}

// A field's wireframe box at its stage: its dim dotted shape, dashed edges, then solid edges round
// its text.
function box(scrub: Scrub, field: Field, inks: ClueInks): void {
	const stage = built(field, scrub)

	switch (stage) {
		case PAIR: {
			solid(scrub, field, inks)
			break
		}

		case 1: {
			sketched(scrub, field, CROSSED)
			break
		}

		default: {
			sketched(scrub, field, UNBUILT)
		}
	}
}

function boxes(scrub: Scrub): void {
	for (const field of fields_in(scrub)) box(scrub, field, BRIGHT)
}

const run_board_theme_rk800_mesh = { boxes, built, fields_in, mesh_rows }

export { run_board_theme_rk800_mesh }
export type { Field }
