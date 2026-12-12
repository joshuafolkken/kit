import type { Point, ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_draw, type ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rk800_clues, type Card } from './run-board-theme-rk800-clues'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_mode } from './run-board-theme-rk800-mode'
import { run_board_theme_rk800_parts, type Stage } from './run-board-theme-rk800-parts'

// The rk800 theme's objective menu, the first thing a ROW's panel shows once the board has entered
// scan mode: the list that floats up in front of the character. Source: video GHgSKxaCq1Q (Public
// Enemy), entries 399.398 s and 532.329 s.
// - Layout: a heading bar — a pale grey band, dark text, a bracket and a double line at each end —
//   its first word bold ("INVESTIGATE THE ATTACK"); under it, indented, the items: the first blue
//   behind a blue bar, the others pale in a dark box with a small bracket at its right end.
// - Motion, in the order of 399.398 s: it fades in in place — the heading's band, its text, the
//   other items, then the blue first one, in long overlapping fades — stands still a moment, rises
//   in the frame as the camera moves in (532.329 s, a quarter of the height), and fades out leaving
//   to the upper right.
// - No sound of its own.
// Mapping: the heading names the new lane, the items its clues — what the analysis after it reads,
// the first the one it starts on. The times are shares of the menu's stay, which ends as the
// investigation starts (`run-board-theme-rk800-clues.ts` → `lead_ticks`).
// Left out: the menu growing to about twice its size as the camera closes in — one step of
// enlargement reads as a jump in characters; the rise alone is kept.
// Chosen: the words, and the rows it rises and leaves by.

const { put_in, share_of } = run_board_theme_draw
const { lead_ticks } = run_board_theme_rk800_clues
const { RGB } = run_board_theme_rk800_data
const { VIEW } = run_board_theme_rk800_mode
const { bold, ink, mix, on, thin_on } = run_board_theme_rk800_parts

// The menu's moments, in shares of its stay: each part's fade starts at its own and ends at `full`.
const MENU = {
	band_from: 0.03,
	text_from: 0.06,
	items_from: 0.12,
	first_from: 0.21,
	full: 0.36,
	rise_from: 0.45,
	rise: 0.25,
	out_from: 0.73,
	rows: 2,
	x: 1,
	up: 3,
	verb: 'INVESTIGATE',
	subject: ' THE NEW LANE',
	item: 'ANALYZE',
}
// The stretches of its stay the menu holds still: before its band fades in, between its fades and
// its rise, between its rise and its leaving.
const HOLDS = [
	{ low: -Infinity, high: MENU.band_from },
	{ low: MENU.full, high: MENU.rise_from },
	{ low: MENU.rise_from + MENU.rise, high: MENU.out_from },
]
// Measured from pixels: the heading's band and its text, the first item's bar and text, the other
// items' text and box.
const TONE = {
	band: '172;175;180',
	band_text: '65;69;74',
	bar: '87;147;196',
	first: '98;136;168',
	item: '167;175;185',
	box: '72;80;97',
}

// How far through its stay the menu is at `age` ticks of a ROW of `letters`: 0 to 1, over 1 once
// the investigation has started.
function stay_share(age: number, letters: number): number {
	return (age - VIEW.from) / Math.max(1, lead_ticks(letters) - VIEW.from)
}

// A part's opacity: fading in from its own moment, out with the whole menu.
function opacity(share: number, from: number): number {
	const out = share_of(share, MENU.out_from, 1 - MENU.out_from)

	return share_of(share, from, MENU.full - from) * (1 - out)
}

// Where the heading stands: risen with the camera, then leaving to the upper right.
function origin(stage: Stage, share: number): Point {
	const up = Math.round(MENU.rows * share_of(share, MENU.rise_from, MENU.rise))
	const out = Math.round(MENU.rows * share_of(share, MENU.out_from, 1 - MENU.out_from))

	return { x: MENU.x + out, y: stage.bottom - MENU.up - up - out }
}

// The heading bar: its band first, its text following.
function heading(stage: Stage, at: Point, share: number): void {
	const ground = mix(RGB.night, TONE.band, opacity(share, MENU.band_from))
	const text = mix(ground, TONE.band_text, opacity(share, MENU.text_from))
	const x = at.x + '[║ '.length

	put_in(stage.pane, at, `[║ ${MENU.verb}${MENU.subject} ║]`, thin_on(text, ground))
	put_in(stage.pane, { x, y: at.y }, MENU.verb, on(text, ground))
}

// The first item: blue behind its blue bar.
function first_item(stage: Stage, at: Point, title: string, share: number): void {
	const shown = opacity(share, MENU.first_from)
	const room = Math.max(0, stage.right - at.x - MENU.item.length - 1)

	put_in(stage.pane, at, '▌', ink(mix(RGB.night, TONE.bar, shown)))
	put_in(stage.pane, { x: at.x + 1, y: at.y }, MENU.item, bold(mix(RGB.night, TONE.first, shown)))
	put_in(
		stage.pane,
		{ x: at.x + 1 + MENU.item.length, y: at.y },
		` ${title}`.slice(0, room),
		ink(mix(RGB.night, TONE.first, shown)),
	)
}

// Another item: pale in its dark box, a small bracket at the box's right end.
function item(stage: Stage, at: Point, title: string, share: number): void {
	const shown = opacity(share, MENU.items_from)
	const ground = mix(RGB.night, TONE.box, shown)
	const text = mix(ground, TONE.item, shown)
	const room = Math.max(0, stage.right - at.x - MENU.item.length - '  ⌟'.length)

	put_in(stage.pane, at, ` ${MENU.item} ${title.slice(0, room)} ⌟`, thin_on(text, ground))
	put_in(stage.pane, { x: at.x + 1, y: at.y }, MENU.item, on(text, ground))
}

// The menu at `share` of its stay: the heading and an item for each of the lane's clues.
function menu(stage: Stage, cards: ReadonlyArray<Card>, share: number): void {
	const at = origin(stage, share)

	heading(stage, at, share)

	for (const [index, card] of cards.entries()) {
		const spot = { x: at.x + 1, y: at.y + index + 1 }

		if (index === 0) first_item(stage, spot, card.title, share)
		else item(stage, spot, card.title, share)
	}
}

// Whether the menu still stands in the panel of the ROW `draw` shows.
function is_standing(draw: ThemeDraw): boolean {
	const { row } = draw.s

	return row.is_typing && stay_share(row.age, row.total) < 1
}

// The menu in the panel, for the ROW's age with its fraction: it fades, rises and leaves on every
// frame.
function objective(draw: ThemeDraw, stage: Stage, cards: ReadonlyArray<Card>): void {
	const { row } = draw.s

	menu(stage, cards, stay_share(row.age + row.lapse, row.total))
}

// Whether the menu's look changes through the ROW's own tick of `state`: anywhere but where it holds
// whole — between its fades and its rise, between its rise and its leaving — or before its band fades
// in.
function is_menu_moving(state: ThemeState): boolean {
	const { row } = state
	const from = stay_share(row.age, row.total)
	const to = stay_share(row.age + 1, row.total)
	const is_held = HOLDS.some((hold) => from >= hold.low && to <= hold.high)

	return row.is_typing && from < 1 && !is_held
}

const run_board_theme_rk800_objective = {
	MENU,
	is_menu_moving,
	is_standing,
	objective,
	opacity,
	origin,
	stay_share,
}

export { run_board_theme_rk800_objective }
