import { run_board_theme_draw, type Pane, type ThemeDraw } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Point } from './run-board-theme-host-types'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_replay, type ClueInks } from './run-board-theme-rk800-replay'
import type { Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's reconstruction of the lane itself, in the open part of a ROW's area between
// the stamp and the timeline: the board's own data as the replayed wireframe. The new lane's fields
// as wireframe boxes: corner dots, then dashed edges as the head crosses a box, then solid edges
// and the field's text fading in; the head rewinding takes them apart again. Two dim copies of the
// lane's row offset from its outline, sliding onto it at the head.
//
// Source (video JASyd9kQqnM, The Hostage): the replayed figure, a thin white outline that moves
// with the timeline's head and stands doubled where its poses overlap, 226 to 237 s and 354 to 372 s.

const { cell_at, code_points, repeated } = run_board_theme_host_grid
const { PAIR, clamped, put_in } = run_board_theme_draw
const { RGB, TIMELINE } = run_board_theme_rk800_data
const { ink, mix } = run_board_theme_rk800_parts
const { fields_of } = run_board_theme_rk800_replay

// The boxes: the column they start on (right of the stamp) and their rows, counted up from the last.
const MESH = { left: 22, up: 5 }
// A field's box: the cells its frame adds to its text, the gap to the next, the columns its text
// takes to fade in behind the head.
const FRAME = { pad: 4, gap: 1, fade: 4, least: 2 }
// The ghosts: how far off the outline they start, and how dim they are.
const GHOST = { off: 3, dim: 0.6, art_up: 3 }
const DOTS = ink(RGB.steel)

// A field's box in the mesh: its text and its columns.
interface Field {
	text: string
	x: number
	w: number
}

// `ch` on a blank cell of the pane only: the mesh and the ghosts never cover a drawn part.
function put_free(pane: Pane, at: Point, ch: string, style: string): void {
	const here = cell_at(pane.grid, pane.box.y + at.y, pane.box.x + at.x)

	if (here[0] === ' ') put_in(pane, at, ch, style)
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

// One letter of the lane's row as its two ghosts: over and under the outline, closing in on it the
// nearer the head is.
function ghost_pair(scrub: Scrub, index: number, ch: string): void {
	const ahead = index - scrub.head

	if (ch === ' ' || ahead <= 0) return
	const off = Math.min(GHOST.off, Math.ceil(ahead / PAIR))
	const x = TIMELINE.track_x + index
	const y = scrub.pane.box.h - GHOST.art_up
	const style = ink(mix(RGB.soft, RGB.night, GHOST.dim))

	put_free(scrub.pane, { x: x - off, y: y - 1 }, ch, style)
	put_free(scrub.pane, { x: x + off, y: y + 1 }, ch, style)
}

// The lane's row ahead of the head, as two dim copies sliding onto its outline; none once it has typed.
function ghosts(draw: ThemeDraw, scrub: Scrub): void {
	if (scrub.is_done) return
	const cells = code_points(draw.api.layout.row_text).slice(0, scrub.width)

	for (const [index, ch] of cells.entries()) ghost_pair(scrub, index, ch)
}

// The lane's fields laid side by side in the mesh, each box as wide as its text; a text that would
// run past the area's right edge is cut, and a box with no room is left out.
function fields_in(draw: ThemeDraw, scrub: Scrub): Array<Field> {
	const limit = scrub.pane.box.w - 1
	const fields: Array<Field> = []
	let x = MESH.left

	for (const { title } of fields_of(draw)) {
		const text = title.slice(0, Math.max(0, limit - x - FRAME.pad))

		if (text.length >= FRAME.least) fields.push({ text, x, w: text.length + FRAME.pad })
		x += text.length + FRAME.pad + FRAME.gap
	}

	return fields
}

// How far a box is built: 0 its corner dots, 1 dashed as the head crosses it, 2 solid behind the head.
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

// A box not yet solid: its corner dots, and dashed edges between them once the head is crossing it.
function sketch(scrub: Scrub, field: Field, edge: string): void {
	const end = field.x + field.w - 1

	for (const y of mesh_rows(scrub.pane)) {
		put_in(scrub.pane, { x: field.x, y }, '·', DOTS)
		put_in(scrub.pane, { x: field.x + 1, y }, edge, DOTS)
		put_in(scrub.pane, { x: end, y }, '·', DOTS)
	}
}

// A field's wireframe box at its stage: corner dots, dashed edges, then solid edges round its text.
function box(scrub: Scrub, field: Field, inks: ClueInks): void {
	const [, low] = mesh_rows(scrub.pane)
	const stage = built(field, scrub)
	const inner = field.w - PAIR

	if (stage < PAIR) {
		sketch(scrub, field, stage === 1 ? repeated('╌', inner) : '')

		return
	}

	box_top(scrub, field, inks)
	put_in(scrub.pane, { x: field.x, y: low }, `└${repeated('─', inner)}┘`, inks.line)
}

function boxes(draw: ThemeDraw, scrub: Scrub, inks: ClueInks): void {
	for (const field of fields_in(draw, scrub)) box(scrub, field, inks)
}

const run_board_theme_rk800_mesh = { boxes, built, ghosts }

export { run_board_theme_rk800_mesh }
