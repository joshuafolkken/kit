import { run_board_theme_draw, type Pane, type ThemeDraw } from './run-board-theme-draw'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Channel, Point } from './run-board-theme-host-types'
import { run_board_theme_rk800_analysis, type Reading } from './run-board-theme-rk800-analysis'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_parts, type Stage } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_replay, type Card } from './run-board-theme-rk800-replay'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'

// The rk800 theme's panel through a ROW: the investigation in the game's order, one scene (video
// JASyd9kQqnM, The Hostage, 214 to 237 s), drawn with PROGRESS's own parts
// (`run-board-theme-rk800-analysis.ts`).
// 1. The clue analysis, once per clue of the new lane (its number, its state, its title): the
//    reticle comes onto the clue (215 to 216.6 s), HOLD △ TO ANALYZE (217 s), the gauge fills
//    under COLLECTING DATA (217.15 to 218.35 s), the tally "n/m CLUES TO ANALYZE" steps over its
//    red bar and the clue's card builds — a blue mark, a bold heading, a thin line (218.4 s).
// 2. The tally full: PROCESSING DATA, the bar blue, the RECONSTRUCT prompt (223.78 s).
// 3. The reconstruction (225.35 s on): the replayed figure — the lane's fields as thin white
//    outlines, the board's own data in the figure's place — moves with the timeline's head, back
//    fast as it rewinds and forward as it plays, its earlier places left as dimmer outlines where
//    the game's figure stands doubled; USE L2 OR R2 TO REVIEW THE RECONSTRUCTION over it (226 to
//    229 s). At the completion the figure stands still and the padlock opens over it, white, then
//    blue (369.5 to 371 s).
//
// Chosen, the source not giving them: the share of a clue's time the reticle takes to reach it,
// where the cards stand in the panel, the figure's width and how far apart its earlier places are.

const { repeated } = run_board_theme_host_grid
const { PAIR, clear_pane, put_in, share_of } = run_board_theme_draw
const { ANALYSIS, RGB, STAMP } = run_board_theme_rk800_data
const { COLLECTING, FINISH, PROCESSING, bar, finished_head, readout, reticle, running_head } =
	run_board_theme_rk800_analysis.parts
const { tally_line } = run_board_theme_rk800_analysis.parts
const { bold, duo, ink, mix, plate, ring, stage_of } = run_board_theme_rk800_parts
const { fields_of } = run_board_theme_rk800_replay
const { read_age } = run_board_theme_rk800_scrub
const { CARD_AT, CLUE_LAND: LAND, LOCK, REPLAY } = run_board_theme_rk800_tables

// Where the cards stand: the first two on the row under the head, the third under the readout.
const CARD_ROWS = { top: 1, low: 5, text_x: 2 }
// The figure: the share of the panel's width it may take, the cells a field's frame adds to its
// text, its rows, and how far off its earlier places stand — wide apart behind a rewind.
const FIGURE = {
	share: 0.6,
	pad: 4,
	back: { count: 4, step: 3 },
	on: { count: 2, step: -2 },
	dim: 0.35,
	fade: 0.15,
}
// The tutorial's two lines over the figure: each a run of words, the bold ones marked.
type Run = readonly [text: string, is_bold: boolean]
const REVIEW: ReadonlyArray<ReadonlyArray<Run>> = [
	[
		['USE ', false],
		['L2', true],
		[' OR ', false],
		['R2', true],
		[' TO REVIEW', false],
	],
	[['THE RECONSTRUCTION', true]],
]

// The panel at a tick: its stage, the scrub, the lane's clues and the frame being drawn.
interface View {
	stage: Stage
	scrub: Scrub
	cards: ReadonlyArray<Card>
	draw: ThemeDraw
}

// How far the clue being analysed is through its time: from the clue before it to its own reading.
function clue_share(scrub: Scrub): number {
	const times = Object.values(CARD_AT)
	const from = times[scrub.found - 1] ?? 0
	const until = times[scrub.found] ?? 1

	return share_of(scrub.share, from, until - from)
}

// Where clue `index`'s card stands in the panel.
function card_spot(stage: Stage, index: number): Point {
	const x = index === 1 ? Math.floor(stage.right / PAIR) : 1

	return { x, y: index < PAIR ? CARD_ROWS.top : CARD_ROWS.low }
}

// The cards of the clues read, each built two letters a tick from its reading: the blue mark, the
// heading bold and its line thin.
function cards(view: View): void {
	const { stage, scrub } = view

	for (const [index, card] of view.cards.slice(0, scrub.found).entries()) {
		const at = card_spot(stage, index)
		const shown = Math.max(0, Math.ceil(read_age(scrub, index) * STAMP.pace))
		const title = card.title.slice(0, Math.min(shown, stage.right - at.x - CARD_ROWS.text_x))
		const line = card.line.slice(0, Math.max(0, shown - title.length))

		put_in(stage.pane, at, '▌', bold(RGB.blue))
		duo(stage.pane, { x: at.x + CARD_ROWS.text_x, y: at.y }, [title, line], RGB.white)
	}
}

// The tally of the clues read over its bar: red while any is unread, blue once all are.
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

// Every clue read: the readout processed, the bar blue, then the RECONSTRUCT prompt typing.
function prompting(view: View): void {
	const { stage, scrub, draw } = view
	const since = read_age(scrub, view.cards.length - 1) - FINISH.fade

	if (since < 0) running_head(stage, true, draw.tick)
	else finished_head(stage, Math.floor(since), draw.tick)
	reticle(stage.pane, { x: ANALYSIS.reticle_x, y: stage.body + 1 }, 1, draw.tick)
	readout(stage, { share: 1, is_done: true, accent: RGB.blue }, PROCESSING)
	cards(view)
	foot(view)
}

// The figure's three rows: the lane's fields side by side, each a box round its text, cut so the
// figure keeps to its share of the panel; the boxes empty where `is_bare`.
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

function figure_rows(view: View, is_bare: boolean): Array<string> {
	const texts = figure_texts(view)
	const inners = texts.map((text) => repeated('─', text.length + PAIR))
	const shown = texts.map((text) => (is_bare ? repeated(' ', text.length) : text))

	return [
		inners.map((inner) => `┌${inner}┐`).join(''),
		shown.map((text) => `│ ${text} │`).join(''),
		inners.map((inner) => `└${inner}┘`).join(''),
	]
}

// The figure's rows at column `x`; a place left of the panel is not drawn.
function lay(pane: Pane, at: Point, rows: ReadonlyArray<string>, style: string): void {
	for (const [index, row] of rows.entries()) put_in(pane, { x: at.x, y: at.y + index }, row, style)
}

// The figure's earlier places behind it, the farthest first and dimmest: to its right while the
// head rewinds, to its left while it plays.
function trails(view: View, at: Point): void {
	const { count, step } = view.scrub.is_rewinding ? FIGURE.back : FIGURE.on
	const rows = figure_rows(view, true)

	for (let index = 0; index < count; index++) {
		const dim = 1 - FIGURE.dim - index * FIGURE.fade
		const x = at.x + (count - index) * step

		lay(view.stage.pane, { x, y: at.y }, rows, ink(mix(RGB.white, RGB.night, dim)))
	}
}

// The replayed figure where the head stands on its track, its earlier places behind it as dimmer
// outlines; none once it stands still.
function figure(view: View): void {
	const { stage, scrub } = view
	const rows = figure_rows(view, false)
	const travel = Math.max(0, stage.right - 1 - (rows[0]?.length ?? 0))
	const x = 1 + Math.round((scrub.head / Math.max(1, scrub.width - 1)) * travel)
	const at = { x, y: stage.bottom - PAIR }

	if (!scrub.is_done) trails(view, at)
	lay(stage.pane, at, rows, bold(RGB.white))
}

// One line of the tutorial, flush right, each word in its weight.
function tutorial_line(stage: Stage, y: number, line: ReadonlyArray<Run>): void {
	let x = stage.right - line.reduce((sum, [text]) => sum + text.length, 0)

	for (const [text, is_bold] of line) {
		put_in(stage.pane, { x, y }, text, is_bold ? bold(RGB.white) : ink(RGB.soft))
		x += text.length
	}
}

// The tutorial's lines under the head.
function tutorial(stage: Stage): void {
	for (const [index, line] of REVIEW.entries()) tutorial_line(stage, index + 1, line)
}

// The padlock over the still figure once the lane has typed: its shackle half open, then swung
// clear, its ink easing from white to blue.
function padlock(stage: Stage, row: Channel): void {
	const x = Math.floor(stage.right / PAIR) - 1
	const y = stage.bottom - PAIR - PAIR
	const [back, shackle] = row.cooled >= LOCK.open ? [1, LOCK.swung] : [0, LOCK.half]
	const style = bold(mix(RGB.white, RGB.blue, share_of(row.cooled, LOCK.open, LOCK.blue)))

	if (row.is_typing) return
	put_in(stage.pane, { x: x - back, y }, shackle, style)
	put_in(stage.pane, { x, y: y + 1 }, LOCK.body, style)
}

// The reconstruction: its plate and ring — yellow and quick while the lane types — the tutorial,
// the replayed figure, and the padlock at its completion.
function replaying(view: View): void {
	const { stage, scrub, draw } = view
	const is_open = !scrub.is_done

	plate(stage.pane, { x: 1, y: 0 }, 'RECONSTRUCT', RGB.plate)
	ring(
		stage.pane,
		{ x: stage.right - 1, y: 0 },
		draw.tick * (is_open ? PAIR : 1),
		is_open ? RGB.yellow : RGB.blue,
	)
	if (is_open) tutorial(stage)
	figure(view)
	padlock(stage, draw.s.row)
}

// Whether the panel has reached the reconstruction: the head rewinds or plays the track through.
function is_replaying(scrub: Scrub, clues: number): boolean {
	return scrub.is_done || scrub.share >= REPLAY.from || clues === 0
}

// The panel through a ROW: the clue analysis, the prompt, then the reconstruction.
function panel(draw: ThemeDraw, scrub: Scrub): void {
	const stage = stage_of(draw)
	const view: View = { stage, scrub, cards: fields_of(draw), draw }

	clear_pane(stage.pane)
	if (is_replaying(scrub, view.cards.length)) replaying(view)
	else if (scrub.found < view.cards.length) analysing(view)
	else prompting(view)
}

const run_board_theme_rk800_recon = { clue_share, figure_rows, is_replaying, panel }

export { run_board_theme_rk800_recon }
