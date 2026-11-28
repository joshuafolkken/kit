import { run_board_theme_draw, type Pane, type ThemeDraw } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Channel } from './run-board-theme-host-types'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'

// The rk800 theme's reconstruction scrub, a ROW's moving parts. The timeline's head plays forward
// while the lane's clues are analysed, rewinds to the left end, then plays the whole track through
// as the lane finishes typing; the track is white as far as the head has played. Over the timeline
// the new lane's row stands as dotted line-art and turns solid behind the head. The board's scan
// mode round it is `run-board-theme-rk800-mode.ts`.
//
// Source (video JASyd9kQqnM, The Hostage): the track with its white played part, L2 and R2 — the
// one of the head's direction lit blue — RECONSTRUCT INCOMPLETE over its left end and the yellow
// ticks, 226 to 237 s and 354 to 372 s; the rewind 362 to 366 s.

const { code_points } = run_board_theme_host_grid
const { PAIR, data_pane, put_in, share_of } = run_board_theme_draw
const { RGB, STAMP, TIMELINE } = run_board_theme_rk800_data
const { bold, ink, mix, on } = run_board_theme_rk800_parts
const { CARD_AT, REPLAY } = run_board_theme_rk800_tables

// The scrub at a tick: the area's pane, the track's width, the head's cell on it, whether the head
// rewinds and whether the lane has typed; how far the lane's typing has played (`share`, 0 to 1)
// over how many ticks (`span`), and how many of its clues are read.
interface Scrub {
	pane: Pane
	width: number
	head: number
	is_rewinding: boolean
	is_done: boolean
	share: number
	span: number
	found: number
}

// The track's styles behind the head and ahead of it.
const PLAYED = { tick: bold(RGB.yellow), line: bold(RGB.white) }
const AHEAD = { tick: ink(mix(RGB.yellow, RGB.night, TIMELINE.unlit)), line: ink(RGB.plate) }
// The line-art's row, counted up from the timeline's.
const ART_UP = 3

// How far the lane's typing has played: from its first ticks' end to its last letter.
function play_share(row: Channel): number {
	if (!row.is_typing) return 1

	return share_of(row.length, STAMP.rewind, Math.max(1, row.total - STAMP.rewind))
}

// Where on the track the head stands once the typing has played `share`: forward to `reach`, back
// to the left end, then the whole track through.
function head_share(share: number): number {
	const { from, back, reach } = REPLAY

	if (share < from) return (share / from) * reach
	if (share < back) return reach * (1 - share_of(share, from, back - from))

	return share_of(share, back, 1 - back)
}

// The clues read of `clues` once the typing has played `share`.
function found_of(share: number, clues: number): number {
	const read = Object.values(CARD_AT).filter((at) => share >= at).length

	return share >= 1 ? clues : Math.min(clues, read)
}

// The ticks since clue `index` was read: under 0 while it is unread, endless once the lane has typed.
function read_age(scrub: Scrub, index: number): number {
	const at = Object.values(CARD_AT)[index] ?? 1

	return scrub.is_done ? Infinity : (scrub.share - at) * scrub.span
}

function scrub_of(draw: ThemeDraw, clues: number): Scrub {
	const { row } = draw.s
	const pane = data_pane(draw)
	const taken = TIMELINE.track_x + TIMELINE.box_w + TIMELINE.tail + PAIR
	const width = Math.max(TIMELINE.min, pane.box.w - taken)
	const share = play_share(row)
	const is_rewinding = row.is_typing && share >= REPLAY.from && share < REPLAY.back
	const head = Math.round(head_share(share) * (width - 1))
	const span = Math.max(1, row.total - STAMP.rewind)
	const found = found_of(share, clues)

	return { pane, width, head, is_rewinding, is_done: !row.is_typing, share, span, found }
}

// The cells from one yellow tick to the next on a track `width` wide.
function tick_every(width: number): number {
	return Math.max(PAIR, Math.floor(width / (TIMELINE.ticks + 1)))
}

// The yellow ticks stand evenly along the track.
function is_tick(index: number, width: number): boolean {
	return index > 0 && index % tick_every(width) === 0
}

// A cell of the track: the scrub head, a yellow tick, the line — lit where the head has played.
function track_cell(index: number, scrub: Scrub): readonly [string, string] {
	if (index === scrub.head) return ['●', PLAYED.line]
	const inks = index < scrub.head ? PLAYED : AHEAD

	return is_tick(index, scrub.width) ? ['┃', inks.tick] : ['━', inks.line]
}

// How the reconstruction stands, over the track's left end: pale while open, blue once complete.
function status(scrub: Scrub): void {
	const { pane, is_done } = scrub
	const [text, style] = is_done ? [STAMP.closed, bold(RGB.blue)] : [STAMP.open, ink(RGB.text)]

	put_in(pane, { x: TIMELINE.track_x, y: pane.box.h - PAIR }, text, style)
}

// The timeline on the pane's last row: L2, the track and R2 — L2 lit while the head rewinds, R2
// while it plays.
function timeline(scrub: Scrub): void {
	const { pane, width, is_rewinding, is_done } = scrub
	const y = pane.box.h - 1
	const end = TIMELINE.track_x + width + 1
	const is_playing = !is_rewinding && !is_done

	put_in(pane, { x: 1, y }, ' L2 ', on(RGB.white, is_rewinding ? RGB.blue : RGB.plate))

	for (let index = 0; index < width; index++) {
		put_in(pane, { x: TIMELINE.track_x + index, y }, ...track_cell(index, scrub))
	}

	put_in(pane, { x: end, y }, ' R2 ', on(RGB.white, is_playing ? RGB.blue : RGB.plate))
	status(scrub)
}

function is_blank(cells: ReadonlyArray<string>, at: number): boolean {
	return (cells[at] ?? ' ') === ' '
}

// A field's outline: a dot at each end of it, dashes between.
function outline_glyph(cells: ReadonlyArray<string>, index: number): string {
	if (is_blank(cells, index)) return ' '

	return is_blank(cells, index - 1) || is_blank(cells, index + 1) ? '·' : '╌'
}

// The new lane's row over the track, column for column: dotted outlines of its fields, solid behind
// the head.
function lane_art(draw: ThemeDraw, scrub: Scrub): void {
	const { pane, width, head } = scrub
	const cells = code_points(draw.api.layout.row_text).slice(0, width)
	const outline = cells.map((_, index) => outline_glyph(cells, index)).join('')
	const solid = cells.slice(0, head + 1).join('')
	const y = pane.box.h - ART_UP
	const x = TIMELINE.track_x

	put_in(pane, { x, y }, outline, ink(mix(RGB.soft, RGB.night, STAMP.outline)))
	put_in(pane, { x, y }, solid, ink(RGB.text))
}

const run_board_theme_rk800_scrub = {
	found_of,
	head_share,
	lane_art,
	outline_glyph,
	play_share,
	read_age,
	scrub_of,
	tick_every,
	timeline,
	track_cell,
}

export { run_board_theme_rk800_scrub }
export type { Scrub }
