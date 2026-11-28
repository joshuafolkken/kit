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
// the padlock's sound plays (`LOCK.open` ticks on) its shackle lifts clear and a small blue square
// stands beside it.
//
// Source (video JASyd9kQqnM, The Hostage): a white padlock at the screen's middle fading to a
// blue unlocked one with a small blue square, 369.5 to 371 s.
// Chosen, the source showing the padlock at the completion alone: its glyphs and size, drawing it
// through the rewind and the strokes' order and ticks, and the tick its body fills.

const { PAIR, put_in, share_of } = run_board_theme_draw
const { MOMENTS } = run_board_theme_rk800_clues
const { RGB } = run_board_theme_rk800_data
const { HINT_W } = run_board_theme_rk800_guide
const { bold, on } = run_board_theme_rk800_parts
const { EVENTS, event_rgb, is_confirming } = run_board_theme_rk800_scrub
const { LOCK } = run_board_theme_rk800_tables

// The padlock's glyphs: shut, its shackle over its body's three rows and the keyhole in the
// middle one; open, its shackle a row higher on its left leg alone over a body with no right leg
// in its top edge; the square beside it.
const ART = {
	shackle: ' ┌───┐ ',
	body: ['┌┴───┴┐', '│     │', '└─────┘'],
	keyhole: '╹',
	raised: [' ┌───┐ ', ' │   ╵ '],
	opened: '┌┴────┐',
	square: '■',
}
const WIDTH = ART.shackle.length
// Its shackle's row in the panel — the row over it is the lifted shackle's — its strokes, and the
// cells kept between it and the tutorial's lines.
const PLACE = { top: 2, strokes: 3, clear: 1 }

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

// The padlock open: its shackle lifted a row, its body, its keyhole, and the square beside its
// foot.
function open(pane: Pane, at: Point, inks: LockInks): void {
	const [, ...rest] = ART.body

	lay(pane, { x: at.x, y: at.y - 1 }, ART.raised, inks.line)
	lay(pane, { x: at.x, y: at.y + 1 }, [ART.opened, ...rest], inks.body)
	put_in(pane, keyhole_at(at), ART.keyhole, inks.body)
	put_in(pane, { x: at.x + WIDTH + 1, y: at.y + ART.body.length }, ART.square, inks.line)
}

// The padlock on the reconstruction's page, `kept` rows at the panel's foot left to the last
// clue's card.
function padlock(stage: Stage, scrub: Scrub, kept: number): void {
	const at = spot_of(stage, kept)

	if (at === undefined) return
	const inks = inks_of(scrub)

	if (scrub.is_done && scrub.since >= LOCK.open) open(stage.pane, at, inks)
	else shut(stage.pane, at, strokes_of(scrub), inks)
}

const run_board_theme_rk800_lock = { ART, padlock, spot_of, strokes_of }

export { run_board_theme_rk800_lock }
