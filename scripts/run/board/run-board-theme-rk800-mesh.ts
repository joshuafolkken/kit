import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import type { Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's reconstruction of the lane itself, in the open part of a ROW's area over the
// timeline: the board's own data as the replayed wireframe. The new lane's fields as wireframe
// boxes: a dim dotted shape with its text faint in it, then dashed edges as the head crosses a box,
// then solid edges and the field's text fading in; the head rewinding takes them apart again, and
// the completion stands them all. The afterimages over them: `run-board-theme-rk800-trail.ts`.
//
// Source (video JASyd9kQqnM, The Hostage): the replayed figure, a thin white outline that builds
// and comes apart with the timeline's head, 226 to 237 s and 354 to 372 s.

const { repeated } = run_board_theme_host_grid
const { PAIR, clamped, put_in } = run_board_theme_draw
const { RGB, TIMELINE } = run_board_theme_rk800_data
const { bold, ink, mix } = run_board_theme_rk800_parts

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
// A box the head has not reached: how far its outline (the dots' ink) and its text (white) are
// taken to the night, so it stands dimmer than the dashed box and the solid one.
const FAINT = { line: 0.4, text: 0.7 }
const UNBUILT: ClueInks = {
	title: ink(mix(RGB.white, RGB.night, FAINT.text)),
	line: ink(mix(RGB.steel, RGB.night, FAINT.line)),
}

// A field's box in the mesh: its text and its columns.
interface Field {
	text: string
	x: number
	w: number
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

	for (const { title } of scrub.cards) {
		const text = title.slice(0, Math.max(0, limit - x - FRAME.pad))

		if (text.length >= FRAME.least) fields.push({ text, x, w: text.length + FRAME.pad })
		x += text.length + FRAME.pad + FRAME.gap
	}

	return fields
}

// How far a box is built: 0 its dim dotted shape, 1 dashed as the head crosses it, 2 solid behind the head.
function built(field: Field, scrub: Scrub): number {
	const x = head_x(scrub)

	if (scrub.is_done || x >= field.x + field.w) return PAIR

	return x >= field.x ? 1 : 0
}

// The field's text in its box's top edge, fading in behind the head; the edge itself until then.
function box_top(scrub: Scrub, field: Field, inks: ClueInks): void {
	const [y] = mesh_rows(scrub.pane)
	const shown = scrub.is_done ? 1 : clamped((head_x(scrub) - field.x - field.w) / FRAME.fade)
	const style = shown >= 1 ? inks.title : ink(mix(RGB.night, RGB.white, shown))

	put_in(scrub.pane, { x: field.x, y }, `┌ ${field.text} ┐`, inks.line)
	put_in(scrub.pane, { x: field.x + PAIR, y }, field.text, style)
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

// A box the head has not reached, or has rewound past: its shape dotted and dim, its text faint
// where it will stand.
function unbuilt(scrub: Scrub, field: Field): void {
	const [y] = mesh_rows(scrub.pane)

	sketch(scrub, field, repeated('┈', field.w - PAIR), UNBUILT.line)
	put_in(scrub.pane, { x: field.x + 1, y }, ` ${field.text} `, UNBUILT.title)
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
			sketch(scrub, field, repeated('╌', field.w - PAIR), DOTS)
			break
		}

		default: {
			unbuilt(scrub, field)
		}
	}
}

function boxes(scrub: Scrub): void {
	for (const field of fields_in(scrub)) box(scrub, field, BRIGHT)
}

const run_board_theme_rk800_mesh = { FRAME, boxes, built, fields_in, head_x, mesh_rows }

export { run_board_theme_rk800_mesh }
export type { Field }
