import { run_board_theme_draw, type Pane, type ThemeDraw } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Channel, Point } from './run-board-theme-host-types'
import { run_board_theme_rk800_analysis, type Reading } from './run-board-theme-rk800-analysis'
import { run_board_theme_rk800_clues, type Card } from './run-board-theme-rk800-clues'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_guide } from './run-board-theme-rk800-guide'
import { run_board_theme_rk800_mode } from './run-board-theme-rk800-mode'
import { run_board_theme_rk800_objective } from './run-board-theme-rk800-objective'
import { run_board_theme_rk800_parts, type Stage } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'
import { run_board_theme_rk800_trail } from './run-board-theme-rk800-trail'

// The rk800 theme's panel through a ROW: first the objective's menu
// (`run-board-theme-rk800-objective.ts`), then the investigation in the game's order (video
// JASyd9kQqnM, The Hostage, 214 to 237 s and 354 to 372 s), drawn with PROGRESS's own parts
// (`run-board-theme-rk800-analysis.ts`).
// 1. The clue analysis, once per clue of the new lane (its number, its state, its title): the
//    reticle comes onto the clue (215 to 216.6 s), HOLD △ TO ANALYZE (217 s), the gauge fills
//    under COLLECTING DATA (217.15 to 218.35 s), the tally "n/m CLUES TO ANALYZE" steps over its
//    red bar and the clue's card builds — a blue △ plate, a bold blue heading, a thin line
//    (218.4 s, 222.6 s).
// 2. The tally full: PROCESSING DATA, the bar blue, the RECONSTRUCT prompt (223.78 s).
// 3. The reconstruction (225.35 s on): the replayed figure — the lane's fields as thin white
//    outlines, the board's own data in the figure's place — moves with the timeline's head, its
//    earlier places left as dimmer outlines where the game's figure stands doubled; the tutorial's
//    lines at the upper right, REWIND TO SEARCH FOR A NEW CLUE as the head rewinds (361 to 364 s),
//    then USE THE RIGHT STICK TO MOVE THE CAMERA (364 to 367 s). At the completion the figure
//    stands still and the padlock opens over it, white, then blue (369.5 to 371 s).
//
// Chosen, the source not giving them: the share of a clue's time the reticle takes to reach it,
// where the cards stand in the panel, the figure's width and how far apart its earlier places are.

const { repeated } = run_board_theme_host_grid
const { BLANK, PAIR, clear_pane, put_in, share_of } = run_board_theme_draw
const { ANALYSIS, PANEL, RGB, STAMP } = run_board_theme_rk800_data
const { COLLECTING, FINISH, PROCESSING, bar, finished_head, readout, reticle, running_head } =
	run_board_theme_rk800_analysis.parts
const { finish_prompt, tally_line } = run_board_theme_rk800_analysis.parts
const { bold, duo, mix, on, ring, stage_of } = run_board_theme_rk800_parts
const { CLUE_LAND: LAND, MOMENTS } = run_board_theme_rk800_clues
const { HINTS, hint } = run_board_theme_rk800_guide
const { is_standing, objective } = run_board_theme_rk800_objective
const { read_age } = run_board_theme_rk800_scrub
const { LOCK } = run_board_theme_rk800_tables
const { VIEW_STAY } = run_board_theme_rk800_mode
const { steps } = run_board_theme_rk800_trail

// Where the cards stand: the first two on the row under the head, the third under the readout;
// on a panel of the usual height or taller the last clue's card stands on the panel's last row
// instead, through the analysis and the reconstruction alike (`kept_card`). `least` is the letters
// of its title a card needs room for to be drawn at all.
const CARD_ROWS = { top: 1, low: 5, text_x: 2, least: 6 }
// The ticks a tutorial message stands at the least, to be read: 1.35 s, so a page of the usual
// length holds both.
const HINT_STAY = 27
// The figure: the share of the panel's width it may take, and the cells a field's frame adds to
// its text; where its earlier places stand is `run-board-theme-rk800-trail.ts` → `steps`.
const FIGURE = { share: 0.6, pad: 4 }

// The panel at a tick: its stage, the scrub, the lane's clues and the frame being drawn.
interface View {
	stage: Stage
	scrub: Scrub
	cards: ReadonlyArray<Card>
	draw: ThemeDraw
}

// How far the clue being analysed is through its time: from the clue before it to its own reading.
function clue_share(scrub: Scrub): number {
	const from = scrub.times[scrub.found - 1] ?? 0
	const until = scrub.times[scrub.found] ?? 1

	return share_of(scrub.share, from, until - from)
}

// Where clue `index`'s card stands in the panel through the analysis.
function card_spot(stage: Stage, index: number): Point {
	const x = index === 1 ? Math.floor(stage.right / PAIR) : 1

	return { x, y: index < PAIR ? CARD_ROWS.top : CARD_ROWS.low }
}

// As much of clue `index`'s heading and line as has typed, two letters a tick from its reading,
// the heading cut to `room` letters; none for a clue the row does not give.
function card_words(view: View, index: number, room: number): [string, string] | undefined {
	const card = view.cards[index]

	if (card === undefined) return undefined
	const shown = Math.max(0, Math.ceil(read_age(view.scrub, index) * STAMP.pace))
	const title = card.title.slice(0, Math.min(shown, room))

	return [title, card.line.slice(0, Math.max(0, shown - title.length))]
}

// Clue `index`'s card at `at`, built two letters a tick from its reading: the blue mark, the
// heading bold and its line thin, on cells it clears first — its own, the gap in it and one past
// its end — so it reads apart from what stood there. A card with no room for `CARD_ROWS.least`
// letters is left out.
function card_at(view: View, index: number, at: Point): void {
	const { pane, right } = view.stage
	const room = right - at.x - CARD_ROWS.text_x
	const words = card_words(view, index, room)

	if (words === undefined || room < CARD_ROWS.least) return
	const [title, line] = words
	const cells = CARD_ROWS.text_x + title.length + (line === '' ? 0 : line.length + 1) + 1

	put_in(pane, at, repeated(' ', cells), BLANK[1])
	put_in(pane, at, '△', on(RGB.white, RGB.blue))
	duo(pane, { x: at.x + CARD_ROWS.text_x, y: at.y }, words, RGB.blue)
}

// The rows the reconstruction's figure and padlock stand up from the panel's last, left to the
// last clue's card: one on a panel of the usual height or taller, none on a shorter one.
function kept_rows(stage: Stage): number {
	return stage.bottom + 1 >= PANEL.rows ? 1 : 0
}

// Whether clue `index`'s card is the kept one: the last clue's, where the panel has its row.
function is_kept(view: View, index: number): boolean {
	return kept_rows(view.stage) > 0 && index === view.cards.length - 1
}

// The cards of the clues read, each where it stands through the analysis; the kept one is
// `kept_card`'s.
function cards(view: View): void {
	for (let index = 0; index < view.scrub.found; index++) {
		if (!is_kept(view, index)) card_at(view, index, card_spot(view.stage, index))
	}
}

// The last clue's card, on the panel's last row from its reading until the view closes: through
// the analysis it types over the tally's bar from the left, the bar standing on to its right
// until the text reaches it; through the reconstruction it has the row to itself, typing on where
// it had not finished. One spot on both pages, so it does not move as the page turns. A shorter
// panel has no row for it and keeps its card where the analysis has it.
function kept_card(view: View): void {
	const { stage, scrub } = view
	const last = view.cards.length - 1

	if (kept_rows(stage) === 0 || scrub.found <= last) return
	card_at(view, last, { x: 1, y: stage.bottom })
}

// The tally of the clues read over its bar: red while any is unread, blue once all are — then
// the last clue's card types over the bar.
function foot(view: View): void {
	const { stage, scrub } = view
	const total = Math.max(1, view.cards.length)
	const is_done = scrub.found >= total
	const reading: Reading = {
		share: scrub.found / total,
		is_done,
		accent: is_done ? RGB.blue : RGB.red,
	}

	tally_line(stage, `${String(scrub.found)}/${String(total)}`, reading.accent, 0)
	bar(stage, reading)
	kept_card(view)
}

// A clue under analysis: the reticle coming onto it from the panel's middle, then closing as the
// gauge fills beside it.
function analysing(view: View): void {
	const { stage, scrub, draw } = view
	const share = clue_share(scrub)
	const gauge = share_of(share, LAND, 1 - LAND)
	const from = Math.floor(stage.right / PAIR)
	const x = Math.round(from - share_of(share, 0, LAND) * (from - ANALYSIS.reticle_x))

	running_head(stage, false, draw.tick)
	reticle(stage.pane, { x, y: stage.body + 1 }, gauge, draw.tick)
	if (share >= LAND) readout(stage, { share: gauge, is_done: false, accent: RGB.red }, COLLECTING)
	cards(view)
	foot(view)
}

// The ticks since the RECONSTRUCT prompt began to type: from the last clue's reading, once its
// count has faded; endless for a row that gives no clue, whose prompt stands whole.
function prompt_since(view: View): number {
	const last = view.cards.length - 1

	return last < 0 ? Infinity : Math.floor(read_age(view.scrub, last) - FINISH.fade)
}

// Every clue read: the readout processed, the bar blue, then the RECONSTRUCT prompt typing.
function prompting(view: View): void {
	const { stage, draw } = view
	const since = prompt_since(view)

	if (since < 0) running_head(stage, true, draw.tick)
	else finished_head(stage, since, draw.tick)
	reticle(stage.pane, { x: ANALYSIS.reticle_x, y: stage.body + 1 }, 1, draw.tick)
	readout(stage, { share: 1, is_done: true, accent: RGB.blue }, PROCESSING)
	cards(view)
	foot(view)
}

// The lane's fields the figure's boxes are sized by, cut so the figure keeps to its share of the
// panel.
function figure_texts(view: View): Array<string> {
	let room = Math.floor(view.stage.right * FIGURE.share)
	const texts: Array<string> = []

	for (const { title } of view.cards) {
		const text = title.slice(0, Math.max(0, room - FIGURE.pad))

		if (text !== '') texts.push(text)
		room -= text.length + FIGURE.pad
	}

	return texts
}

// The figure's three rows: the lane's fields side by side as empty boxes, each as wide as its
// field's text would make it — a moving shape, the stand-in for the game's line-art figure; the
// words themselves stand in the area's boxes and on the panel's last row.
function figure_rows(view: View): Array<string> {
	const widths = figure_texts(view).map((text) => text.length + PAIR)
	const inners = widths.map((width) => repeated('─', width))

	return [
		inners.map((inner) => `┌${inner}┐`).join(''),
		widths.map((width) => `│${repeated(' ', width)}│`).join(''),
		inners.map((inner) => `└${inner}┘`).join(''),
	]
}

// The figure's rows at column `x`; a place left of the panel is not drawn.
function lay(pane: Pane, at: Point, rows: ReadonlyArray<string>, style: string): void {
	for (const [index, row] of rows.entries()) put_in(pane, { x: at.x, y: at.y + index }, row, style)
}

// The figure's earlier places behind it, the farthest first and dimmest: to its right, drawn
// while the head rewinds alone — the page shows no head playing on.
function trails(view: View, at: Point): void {
	const rows = figure_rows(view)

	for (const { shift, style } of steps()) {
		lay(view.stage.pane, { x: at.x + shift, y: at.y }, rows, style)
	}
}

// The replayed figure where the head stands on its track, its earlier places behind it as dimmer
// outlines; none once it stands still.
function figure(view: View): void {
	const { stage, scrub } = view
	const rows = figure_rows(view)
	const travel = Math.max(0, stage.right - 1 - (rows[0]?.length ?? 0))
	const x = 1 + Math.round((scrub.head / Math.max(1, scrub.width - 1)) * travel)
	const at = { x, y: stage.bottom - PAIR - kept_rows(stage) }

	if (scrub.is_rewinding) trails(view, at)
	lay(stage.pane, at, rows, bold(RGB.white))
}

// The ticks the reconstruction's page has stood and those it stands in all: from its first clue
// confirmed, through the rest of the lane's typing, to the view's close.
function page_ticks(scrub: Scrub): { age: number; life: number } {
	const typed = (1 - MOMENTS.first) * scrub.span

	return { age: scrub.is_done ? typed + scrub.since : scrub.since, life: typed + VIEW_STAY }
}

// The tutorial's lines under the head, each standing `HINT_STAY` ticks at the least: to rewind,
// through the head's rewind and on; then to pan the lane, where the page stands long enough for
// both — a shorter page keeps to the first.
function tutorial(stage: Stage, scrub: Scrub): void {
	const { age, life } = page_ticks(scrub)
	const turn = Math.max(HINT_STAY, (MOMENTS.back - MOMENTS.first) * scrub.span)
	const is_second = life - turn >= HINT_STAY && age >= turn

	hint(stage.pane, { right: stage.right, y: 1 }, is_second ? HINTS.camera : HINTS.rewind)
}

// The padlock over the still figure once the lane has typed: its shackle half open, then swung
// clear, its ink easing from white to blue.
function padlock(stage: Stage, row: Channel): void {
	const x = Math.floor(stage.right / PAIR) - 1
	const y = stage.bottom - PAIR - PAIR - kept_rows(stage)
	const [back, shackle] = row.cooled >= LOCK.open ? [1, LOCK.swung] : [0, LOCK.half]
	const style = bold(mix(RGB.white, RGB.blue, share_of(row.cooled, LOCK.open, LOCK.blue)))

	if (row.is_typing) return
	put_in(stage.pane, { x: x - back, y }, shackle, style)
	put_in(stage.pane, { x, y: y + 1 }, LOCK.body, style)
}

// The reconstruction: the prompt as it stood when the page turned — its word typing on and its
// marker sliding in where they had not finished, the marker then staying at the word's end — and
// the ring, yellow and quick while the lane types; the tutorial, which stands on past the
// completion so it can be read, the replayed figure, the padlock at its completion, and the last
// clue's card kept under them.
function replaying(view: View): void {
	const { stage, scrub, draw } = view
	const is_open = !scrub.is_done

	finish_prompt(stage, prompt_since(view))
	ring(
		stage.pane,
		{ x: stage.right - 1, y: 0 },
		draw.tick * (is_open ? PAIR : 1),
		is_open ? RGB.yellow : RGB.blue,
	)
	tutorial(stage, scrub)
	figure(view)
	padlock(stage, draw.s.row)
	kept_card(view)
}

// Whether the panel has reached the reconstruction: its first clue is confirmed.
function is_replaying(scrub: Scrub, clues: number): boolean {
	return scrub.is_done || scrub.share >= MOMENTS.first || clues === 0
}

// The investigation: the clue analysis, the prompt, then the reconstruction.
function investigation(view: View): void {
	const { scrub } = view
	const clues = view.cards.length

	if (is_replaying(scrub, clues)) replaying(view)
	else if (scrub.found < clues) analysing(view)
	else prompting(view)
}

// The panel through a ROW: the objective's menu, then the investigation.
function panel(draw: ThemeDraw, scrub: Scrub): void {
	const stage = stage_of(draw)

	clear_pane(stage.pane)
	if (is_standing(draw)) objective(draw, stage, scrub.cards)
	else investigation({ stage, scrub, cards: scrub.cards, draw })
}

const run_board_theme_rk800_recon = { clue_share, figure_rows, is_replaying, panel }

export { run_board_theme_rk800_recon }
