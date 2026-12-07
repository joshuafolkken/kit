import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Channel,
	ThemeLayout,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import {
	run_board_theme_draw,
	type Pane,
	type ThemeDraw,
} from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rk800_clues, type Card } from './run-board-theme-rk800-clues'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'

// The rk800 theme's reconstruction timeline, a ROW's moving parts, on the area's last three rows.
// The head plays forward to the yellow stretch at the track's end and waits on it until the clue
// there is confirmed; a second stretch then shows at the track's start, the head rewinds to it and
// waits until that clue is confirmed as the lane has typed. The moments are
// `run-board-theme-rk800-clues.ts` → `MOMENTS`; the board's scan mode round the view is
// `run-board-theme-rk800-mode.ts`.
//
// Source (video JASyd9kQqnM, The Hostage), 226 to 237 s and 354 to 372 s:
// - the track, white as far as the head has played and grey ahead; a clue's stretch a cluster of
//   yellow dashes, solid blue once the clue is confirmed (231.5 s beside 233.5 s; 370.3 s);
// - the head a thin line through the track with its time code under it, yellow on a yellow stretch
//   and blue on a blue one (229 s, 231.5 s, 233.5 s);
// - L2 and R2 in brackets, a small triangle over each, the one of the head's direction a blue plate
//   (229 s; 362 to 366 s);
// - RECONSTRUCT INCOMPLETE over the track's left end, blue RECONSTRUCT COMPLETED at the completion
//   (233.5 s, 370.3 s); EVENTS ANALYZED over its right end with its count 0/1, 1/2, then blue 2/2
//   (360 to 370 s); Exit beside its ring at the lower right once a clue is confirmed (360 s on).
// Mapping: the time code counts the lane's typing, in seconds and thousandths.

const { PAIR, data_pane, put_in, share_of } = run_board_theme_draw
const { TICK_MS } = run_board_theme_host_state
const { RGB, STAMP, TIMELINE } = run_board_theme_rk800_data
const { bold, ink, on } = run_board_theme_rk800_parts
const { MOMENTS, STRETCHES, clue_times, fields_of, lead_ticks } = run_board_theme_rk800_clues

// The scrub at a tick: the area's pane, the track's width and the head's cell on it; how far the
// lane's typing has played (`share`, 0 to 1) over how many ticks (`span`); the lane's clues, the
// shares each is read at and how many are; how many of the reconstruction's two clues are confirmed
// and the ticks since the latest was; the share of the lane's own tick gone by at the moment drawn
// (`lapse`), which the head and the bands of light move on.
interface Scrub {
	pane: Pane
	width: number
	head: number
	lapse: number
	is_rewinding: boolean
	is_done: boolean
	share: number
	span: number
	cards: ReadonlyArray<Card>
	times: ReadonlyArray<number>
	found: number
	confirmed: number
	since: number
}

// A cell of the track: its glyph and its style.
type Look = readonly [string, string]

const EVENTS = STRETCHES.length
const SECOND_MS = 1000
const CODE = { seconds: 2, rest: 3 }
// The decimals the ticks since a confirmation keep: worked out from shares, they are rounded
// clear of the arithmetic's dust, so the tick after a confirmation counts a whole 1.
const SINCE_PLACES = 6
const EVENT_RGB = { open: RGB.yellow, flash: RGB.white, held: RGB.blue }
const LABEL = { events: 'EVENTS ANALYZED', exit: '○ Exit', over: '▾' }
// The stops of the head: the middle of each stretch.
const STOPS = STRETCHES.map(({ from, until }) => (from + until) / PAIR)

// How far the lane's typing has played: from its first ticks' end to its last letter; `between` letters
// past the typed ones, the share of the tick gone by (the row types a letter a tick).
function play_share(row: Channel, between = 0): number {
	if (!row.is_typing) return 1

	const lead = lead_ticks(row.total)

	return share_of(row.length + between, lead, Math.max(1, row.total - lead))
}

// Whether the head moves through the tick of `state`: the typing has passed its lead, and the head
// plays forward or rewinds.
function is_head_moving(state: ThemeState): boolean {
	const { row } = state
	const share = play_share(row)
	const is_running = share < MOMENTS.analysed || (share >= MOMENTS.first && share < MOMENTS.back)

	return row.is_typing && row.length >= lead_ticks(row.total) && is_running
}

// Where on the track the head stands once the typing has played `share`: forward to the first
// stretch, waiting there, then back to the second.
function head_share(share: number): number {
	const [end = 1, start = 0] = STOPS

	if (share < MOMENTS.analysed) return (share / MOMENTS.analysed) * end

	return end + (start - end) * share_of(share, MOMENTS.first, MOMENTS.back - MOMENTS.first)
}

// The head's cell on a track `width` wide once the typing has played `share`.
function head_cell(share: number, width: number): number {
	return Math.round(head_share(share) * (width - 1))
}

// The cell of a track `width` wide the head waits on for clue `event` of the reconstruction: the
// middle of its stretch, where the clue is confirmed.
function stop_cell(event: number, width: number): number {
	return Math.round((STOPS[event] ?? 0) * (width - 1))
}

// The clues read of those read at `times` once the typing has played `share`.
function found_of(share: number, times: ReadonlyArray<number>): number {
	return share >= 1 ? times.length : times.filter((at) => share >= at).length
}

// The ticks since clue `index` was read: under 0 while it is unread, endless once the lane has typed.
function read_age(
	scrub: Pick<Scrub, 'times' | 'is_done' | 'share' | 'span'>,
	index: number,
): number {
	const at = scrub.times[index] ?? 1

	return scrub.is_done ? Infinity : (scrub.share - at) * scrub.span
}

// The reconstruction's clues confirmed, and the ticks since the latest was; -1 before the first.
function confirmed_of(row: Channel, share: number, span: number): [number, number] {
	if (!row.is_typing) return [EVENTS, row.cooled]
	if (share < MOMENTS.first) return [0, -1]

	return [1, Number(((share - MOMENTS.first) * span).toFixed(SINCE_PLACES))]
}

// Whether clue `event` of the reconstruction is confirmed on this very tick.
function is_confirming(scrub: Pick<Scrub, 'confirmed' | 'since'>, event: number): boolean {
	return event === scrub.confirmed - 1 && scrub.since >= 0 && scrub.since < 1
}

// A clue's colour, the one source for every part of the view that shows a clue's state — its
// stretch of the track, its pin, its caption's mark, dot, time and rule, the count and the status
// at the completion, the panel's padlock: yellow while it is open, white on the tick it is
// confirmed, blue from then on (video JASyd9kQqnM: yellow 231.5 s, blue 233.5 s and 370.3 s). The
// one-tick white is this theme's rule for a part settling.
function event_rgb(scrub: Pick<Scrub, 'confirmed' | 'since'>, event: number): string {
	if (event >= scrub.confirmed) return EVENT_RGB.open

	return is_confirming(scrub, event) ? EVENT_RGB.flash : EVENT_RGB.held
}

// The row's own words: the event's text, the layout's where a state carries none.
function row_words(state: ThemeState, layout: ThemeLayout): string {
	return state.row.text === '' ? layout.row_text : state.row.text
}

// What the lane's typing has reached: its clues read and the reconstruction's confirmed.
type Reached = Pick<
	Scrub,
	'share' | 'span' | 'cards' | 'times' | 'found' | 'confirmed' | 'since' | 'is_done'
>

// How far the lane's typing `row` has played, and the reconstruction's clues it has confirmed.
function played_of(row: Channel): Pick<Scrub, 'share' | 'span' | 'confirmed' | 'since'> {
	const share = play_share(row)
	const span = Math.max(1, row.total - lead_ticks(row.total))
	const [confirmed, since] = confirmed_of(row, share, span)

	return { share, span, confirmed, since }
}

// What the lane's typing has reached at `state` on the board laid out as `layout`.
function reached_of(state: ThemeState, layout: ThemeLayout): Reached {
	const played = played_of(state.row)
	const cards = fields_of(row_words(state, layout))
	const times = clue_times(cards.length)
	const found = found_of(played.share, times)

	return { ...played, cards, times, found, is_done: !state.row.is_typing }
}

// The scrub at the tick, its head where it stands at the moment drawn: it moves on every frame.
function scrub_of(draw: ThemeDraw): Scrub {
	const { row } = draw.s
	const pane = data_pane(draw)
	const taken = TIMELINE.track_x + TIMELINE.box_w + TIMELINE.tail + PAIR
	const width = Math.max(TIMELINE.min, pane.box.w - taken)
	const reached = reached_of(draw.s, draw.api.layout)
	const { share } = reached
	const is_rewinding = row.is_typing && share >= MOMENTS.first && share < MOMENTS.back
	const moment = row.lapse
	const head = head_cell(play_share(row, moment), width)

	return { ...reached, pane, width, head, lapse: moment, is_rewinding }
}

// The stretch cell `index` of the track lies on: 0 the first, 1 the second, -1 none.
function stretch_at(index: number, width: number): number {
	const at = index / Math.max(1, width - 1)

	return STRETCHES.findIndex(({ from, until }) => at >= from && at <= until)
}

// A stretch's look: dashes while its clue is open, solid once confirmed, in its clue's colour
// (`event_rgb`); none for a stretch not yet shown — the second shows as the first is confirmed.
function stretch_look(which: number, scrub: Scrub): Look | undefined {
	if (which < 0 || which > scrub.confirmed) return undefined

	return [which < scrub.confirmed ? '━' : '╍', bold(event_rgb(scrub, which))]
}

// A cell of the track: the head, a stretch's, or the line — white where the head has played.
function track_cell(index: number, scrub: Scrub): Look {
	const stretch = stretch_look(stretch_at(index, scrub.width), scrub)

	if (index === scrub.head) return ['┃', (stretch ?? ['', bold(RGB.white)])[1]]
	if (stretch !== undefined) return stretch

	return ['━', index < scrub.head ? bold(RGB.white) : ink(RGB.plate)]
}

// How far the lane's typing stands at the head, in milliseconds.
function head_ms(scrub: Scrub): number {
	return Math.round((scrub.head / Math.max(1, scrub.width - 1)) * scrub.span * TICK_MS)
}

// The head's time code: how far the lane's typing stands at the head, in seconds and thousandths.
function time_code(scrub: Scrub): string {
	const ms = head_ms(scrub)
	const seconds = String(Math.floor(ms / SECOND_MS)).padStart(CODE.seconds, '0')

	return `${seconds}:${String(ms % SECOND_MS).padStart(CODE.rest, '0')}`
}

// Over the track: how the reconstruction stands at its left end, the count of its clues at its
// right; both in the last clue's colour once complete — white on that tick, then blue.
function status(scrub: Scrub, y: number): void {
	const { pane, width, confirmed, is_done } = scrub
	const count = `${String(confirmed)}/${String(Math.min(EVENTS, confirmed + 1))}`
	const x = TIMELINE.track_x + width - LABEL.events.length - count.length - 1
	const settled = event_rgb(scrub, EVENTS - 1)
	const [words, style] = is_done ? [STAMP.closed, bold(settled)] : [STAMP.open, ink(RGB.text)]

	put_in(pane, { x: TIMELINE.track_x, y }, words, style)
	put_in(pane, { x, y }, LABEL.events, ink(is_done ? settled : RGB.soft))
	put_in(pane, { x: x + LABEL.events.length + 1, y }, count, is_done ? style : bold(RGB.white))
}

// A key at column `x`: in brackets under its small triangle, a blue plate while it is held.
function key(scrub: Scrub, at: { x: number; y: number }, name: string, is_held: boolean): void {
	const [text, style] = is_held
		? [` ${name} `, on(RGB.white, RGB.blue)]
		: [`[${name}]`, ink(RGB.white)]

	put_in(scrub.pane, { x: at.x + 1, y: at.y - 1 }, LABEL.over, ink(RGB.white))
	put_in(scrub.pane, at, text, style)
}

// Under the track: the head's time code in the head's ink, and Exit from the tick after the first
// clue is confirmed — on that tick the head's code still stands at the track's end, against it.
function under(scrub: Scrub, y: number): void {
	const { pane, head, confirmed } = scrub
	const [, style] = track_cell(head, scrub)
	const x = Math.max(TIMELINE.track_x, TIMELINE.track_x + head - CODE.seconds)

	put_in(pane, { x, y }, time_code(scrub), style)

	if (confirmed > 0 && !is_confirming(scrub, 0)) {
		put_in(pane, { x: pane.box.w - LABEL.exit.length - 1, y }, LABEL.exit, ink(RGB.soft))
	}
}

// The timeline on the pane's last three rows: the status and the count; L2, the track and R2 — L2
// held while the head rewinds, R2 while it plays; the time code.
function timeline(scrub: Scrub): void {
	const { pane, width, is_rewinding, share } = scrub
	const y = pane.box.h - PAIR
	const is_playing = share < MOMENTS.analysed

	status(scrub, y - 1)
	key(scrub, { x: 1, y }, 'L2', is_rewinding)

	for (let index = 0; index < width; index++) {
		put_in(pane, { x: TIMELINE.track_x + index, y }, ...track_cell(index, scrub))
	}

	key(scrub, { x: TIMELINE.track_x + width + 1, y }, 'R2', is_playing)
	under(scrub, y + 1)
}

const run_board_theme_rk800_scrub = {
	EVENTS,
	event_rgb,
	head_cell,
	head_ms,
	head_share,
	is_confirming,
	is_head_moving,
	play_share,
	played_of,
	reached_of,
	read_age,
	scrub_of,
	stop_cell,
	stretch_at,
	time_code,
	timeline,
	track_cell,
}

export { run_board_theme_rk800_scrub }
export type { Scrub }
