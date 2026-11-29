import { run_board_theme_draw, type Pane } from './run-board-theme-draw'
import type { Point } from './run-board-theme-host-types'
import { run_board_theme_rk800_clues } from './run-board-theme-rk800-clues'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_guide } from './run-board-theme-rk800-guide'
import { run_board_theme_rk800_parts, type Stage } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'

// The rk800 theme's padlock, the centre of the panel's reconstruction page: the reconstruction
// being unlocked. While the head rewinds it is drawn in white, a stroke at a time — its shackle,
// its body, its keyhole; on the tick the reconstruction completes it flashes white, then its body
// stands filled in the confirmed clues' blue (`run-board-theme-rk800-scrub.ts` → `event_rgb`); as
// the padlock's sound plays (`LOCK.open` ticks on) its shackle swings to the left, its left leg
// free, stands a row higher `LOCK.swing` ticks later, and a small blue square stands beside it.
//
// Source (video JASyd9kQqnM, The Hostage), frame by frame at fifteen a second: a white padlock
// shut until 369.43 s; its shackle swinging left and up over 369.50 to 369.63 s; open and white
// from 369.70 s, the shackle's right leg in the body's left corner, its left leg free; blue from
// 370.43 s until the view closes.
// Chosen, the source showing the padlock at the completion alone: its glyphs and size, drawing it
// through the rewind and the strokes' order and ticks, and the tick its body fills — the source's
// stands open in white and turns blue after, the board's is blue from the completion.

const { PAIR, put_in, share_of } = run_board_theme_draw
const { MOMENTS } = run_board_theme_rk800_clues
const { RGB } = run_board_theme_rk800_data
const { HINT_W } = run_board_theme_rk800_guide
const { bold, on } = run_board_theme_rk800_parts
const { EVENTS, event_rgb, is_confirming } = run_board_theme_rk800_scrub
const { LOCK } = run_board_theme_rk800_tables

// The padlock's glyphs: shut, its shackle over its body's three rows and the keyhole in the
// middle one; opening, as the source's does (369.50 to 369.70 s, frame by frame): the shackle
// swings to the left — its right leg stays in the body, near its left corner, its left leg comes
// free outside the body — and then stands a little higher; the body does not move. `swung` is
// the shackle to the left with its free leg's tip, `raised` the same a row higher on its held leg,
// `opened` the body's top edge with that one leg in it; the square beside it.
const ART = {
	shackle: ' ┌───┐ ',
	body: ['┌┴───┴┐', '│     │', '└─────┘'],
	keyhole: '╹',
	swung: ['┌───┐', '╵'],
	raised: ['┌───┐', '╵   │'],
	opened: '┌─┴───┐',
	square: '■',
}
const WIDTH = ART.shackle.length
// Its shackle's row in the panel — the row over it is the lifted shackle's — its strokes, the
// cells kept between it and the tutorial's lines, and the cells the open shackle stands out to
// its left.
const PLACE = { top: 2, strokes: 3, clear: 1, lean: 2 }

// The padlock's styles: its lines' and its body's.
interface LockInks {
	line: string
	body: string
}

// Rows of glyphs from `at` down, in one style.
function lay(pane: Pane, at: Point, rows: ReadonlyArray<string>, style: string): void {
	for (const [index, row] of rows.entries()) put_in(pane, { x: at.x, y: at.y + index }, row, style)
}

// Where the padlock's shackle starts: centred in the panel, further left where the tutorial's
// lines would touch it; none on a panel with no room for all of it over `kept` rows at its foot.
function spot_of(stage: Stage, kept: number): Point | undefined {
	const centred = Math.floor((stage.right + 1 - WIDTH) / PAIR)
	const x = Math.min(centred, stage.right - HINT_W - PLACE.clear - WIDTH)
	const last = PLACE.top + ART.body.length

	return x < 1 || last > stage.bottom - kept ? undefined : { x, y: PLACE.top }
}

// The strokes drawn so far: none as the rewind starts, one more at each quarter of it, all three
// from its end on.
function strokes_of(scrub: Scrub): number {
	const rewound = share_of(scrub.share, MOMENTS.first, MOMENTS.back - MOMENTS.first)

	return scrub.is_done
		? PLACE.strokes
		: Math.min(PLACE.strokes, Math.floor(rewound * (PLACE.strokes + 1)))
}

// White lines while the reconstruction is open; at the completion the last clue's colour — white
// on that tick, then blue — its body a plate of it.
function inks_of(scrub: Scrub): LockInks {
	const last = EVENTS - 1
	const rgb = event_rgb(scrub, last)

	if (!scrub.is_done) return { line: bold(RGB.white), body: bold(RGB.white) }

	return { line: bold(rgb), body: on(is_confirming(scrub, last) ? RGB.night : RGB.white, rgb) }
}

// The keyhole's cell of a padlock whose shackle starts at `at`: the middle of its body.
function keyhole_at(at: Point): Point {
	return { x: at.x + Math.floor(WIDTH / PAIR), y: at.y + PAIR }
}

// The padlock shut, as many of its strokes as are drawn: the shackle, the body, the keyhole.
function shut(pane: Pane, at: Point, strokes: number, inks: LockInks): void {
	if (strokes > 0) put_in(pane, at, ART.shackle, inks.line)
	if (strokes > 1) lay(pane, { x: at.x, y: at.y + 1 }, ART.body, inks.body)
	if (strokes > PAIR) put_in(pane, keyhole_at(at), ART.keyhole, inks.body)
}

// The padlock opening: its shackle swung to the left, its left leg free of its body, and once
// `is_raised` a row higher with the square beside the padlock's foot; its body and keyhole stay.
function open(pane: Pane, at: Point, inks: LockInks, is_raised: boolean): void {
	const [, ...rest] = ART.body
	const left = at.x - PLACE.lean

	if (is_raised) lay(pane, { x: left, y: at.y - 1 }, ART.raised, inks.line)
	else lay(pane, { x: left, y: at.y }, ART.swung, inks.line)
	lay(pane, { x: at.x, y: at.y + 1 }, [ART.opened, ...rest], inks.body)
	put_in(pane, keyhole_at(at), ART.keyhole, inks.body)
	if (!is_raised) return
	put_in(pane, { x: at.x + WIDTH + 1, y: at.y + ART.body.length }, ART.square, inks.line)
}

// The padlock on the reconstruction's page, `kept` rows at the panel's foot left to the last
// clue's card.
function padlock(stage: Stage, scrub: Scrub, kept: number): void {
	const at = spot_of(stage, kept)

	if (at === undefined) return
	const inks = inks_of(scrub)

	if (scrub.is_done && scrub.since >= LOCK.open) {
		open(stage.pane, at, inks, scrub.since >= LOCK.open + LOCK.swing)
	} else shut(stage.pane, at, strokes_of(scrub), inks)
}

const run_board_theme_rk800_lock = { ART, padlock, spot_of, strokes_of }

export { run_board_theme_rk800_lock }
