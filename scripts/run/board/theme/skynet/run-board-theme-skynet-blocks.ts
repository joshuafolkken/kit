import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Grid, ThemeLayout } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { Area } from './run-board-theme-skynet-circuit'

// The small text blocks left and right of the reboot's panel (YouTube D8kezWRetKA, from 7.47 s;
// https://youtu.be/D8kezWRetKA?t=7), built at the user's direction (2026-12-06): a label and a row of
// figures on the left, a block top right and one lower right, each typing in at the film's instants
// and typed again where the film clears and retypes it (read as the share of light pixels in each
// block's place on every 60 fps frame), hidden on the glitch frames as the film's are. The text was
// read per pass on the 2560x1440 upload, frames averaged where the camera holds: a word read whole is
// the film's text; a word with any unread glyph is a dim mark of its read length, never a guess.

const { bg, fg, put } = run_board_theme_host_grid

// A line's words: the film's text where every glyph was read, else a mark (`MARK`) a glyph of the
// unread word, never a guess.
type Line = ReadonlyArray<string>

// A typing: the block clears at `clear`, its letters arrive one by one from `from` to `to`, and it
// shows `lines` — the pass's own text, as the film retypes other words.
interface Typing {
	clear: number
	from: number
	to: number
	lines: ReadonlyArray<Line>
}

interface Block {
	side: 'left' | 'right'
	// The first line's row as a share of the screen's height.
	top: number
	is_label: boolean
	typings: ReadonlyArray<Typing>
}

const MARK = '▪'
// Unread figures: a pair, three.
const PAIR = '▪▪'
const TRIPLE = '▪▪▪'
// Left: a light label bar of five glyphs and three pairs of figures under it; no glyph of either
// could be read on any pass.
const FIGURES: ReadonlyArray<Line> = [[PAIR, PAIR, PAIR]]
// Right top: pass 1 shows other words (unread); passes 2-4 read SYSTEMS / NOMINAL / ERROR and three
// figures (unread), the second line unread on pass 2.
const TOP_FIRST: ReadonlyArray<Line> = [['▪▪▪▪▪▪'], [TRIPLE, TRIPLE]]
const TOP_READ: ReadonlyArray<Line> = [['SYSTEMS'], ['NOMINAL'], ['ERROR', TRIPLE]]
// Right lower: passes 1, 2 and 4 unread; pass 3 reads CRITICAL over two unread words; pass 5, held to
// the cut, reads CRITICAL / MINIMUM, two unread words, and a last word whose first glyphs a bright
// streak covers and whose end the picture's edge cuts.
const LAST_WORD = '▪▪▪▪▪▪▪▪▪▪'
const LOWER_UNREAD: ReadonlyArray<Line> = [['▪▪▪▪▪▪▪▪'], ['▪▪▪▪▪▪'], [LAST_WORD]]

const BLOCKS: ReadonlyArray<Block> = [
	{
		side: 'left',
		top: 0.35,
		is_label: true,
		typings: [{ clear: 633, from: 633, to: 717, lines: [['▪▪▪▪▪']] }],
	},
	{
		side: 'left',
		top: 0.43,
		is_label: false,
		typings: [
			{ clear: 667, from: 667, to: 800, lines: FIGURES },
			{ clear: 2450, from: 2567, to: 2717, lines: FIGURES },
			{ clear: 3417, from: 3483, to: 3700, lines: FIGURES },
			{ clear: 4383, from: 4467, to: 4583, lines: FIGURES },
			{ clear: 5083, from: 5117, to: 5450, lines: FIGURES },
		],
	},
	{
		side: 'right',
		top: 0.35,
		is_label: false,
		typings: [
			{ clear: 633, from: 633, to: 767, lines: TOP_FIRST },
			{
				clear: 1117,
				from: 1167,
				to: 1283,
				lines: [['SYSTEMS'], ['▪▪▪▪▪▪▪'], ['ERROR', TRIPLE]],
			},
			{ clear: 2733, from: 2783, to: 2983, lines: TOP_READ },
			{ clear: 3483, from: 3550, to: 3700, lines: TOP_READ },
		],
	},
	{
		side: 'right',
		top: 0.7,
		is_label: false,
		typings: [
			{ clear: 583, from: 633, to: 800, lines: LOWER_UNREAD },
			{ clear: 1033, from: 1167, to: 1300, lines: LOWER_UNREAD },
			{ clear: 1850, from: 1867, to: 2433, lines: [['CRITICAL'], [PAIR, TRIPLE]] },
			{ clear: 2517, from: 2650, to: 2850, lines: LOWER_UNREAD },
			{
				clear: 3017,
				from: 3433,
				to: 3617,
				lines: [['CRITICAL'], ['MINIMUM'], [PAIR, TRIPLE], [LAST_WORD]],
			},
		],
	},
]

// The film's blocks are white-cyan on the red vision (the ENDING's HUD reads #9FD0F5-#A6D7FF), the
// label a light bar with dark letters; the marks dimmed, as they stand for unread words.
const STYLES = {
	text: fg('166;215;255'),
	mark: fg('96;160;180'),
	label: `${fg('40;70;80')}${bg('150;210;225')}`,
}
const GAP = 1

function width_of(line: Line): number {
	return line.map((word) => word.length + GAP).reduce((sum, size) => sum + size, -GAP)
}

function letters_of(typing: Typing): number {
	return typing.lines.flat().reduce<number>((sum, word) => sum + word.length, 0)
}

// The typing under way at `ms` and its letters shown so far, or undefined before the first.
function typed(block: Block, ms: number): { typing: Typing; count: number } | undefined {
	const typing = block.typings.findLast(({ clear }) => clear <= ms)

	if (!typing) return undefined
	const share = (ms - typing.from) / Math.max(1, typing.to - typing.from)
	const all = letters_of(typing)

	return { typing, count: Math.max(0, Math.min(all, Math.floor(share * all) + 1)) }
}

// A typing's letters' moments, spread evenly from its `from` to its `to`.
function typing_moments(typing: Typing): Array<number> {
	const { from, to } = typing
	const count = letters_of(typing)

	return Array.from({ length: count }, (_, index) => from + ((to - from) * index) / count)
}

// Each letter's moment over every typing, in order.
function letter_moments(): Array<number> {
	const typings = BLOCKS.flatMap((block) => block.typings)

	return typings.flatMap((typing) => typing_moments(typing)).toSorted((left, right) => left - right)
}

// Where `block` stands beside `panel`, the same over its passes, or undefined where its widest pass
// does not fit whole (it is dropped).
function place_of(
	block: Block,
	panel: Area,
	layout: ThemeLayout,
): { x: number; y: number } | undefined {
	const lines = block.typings.flatMap((typing) => typing.lines)
	const width = Math.max(...lines.map((line) => width_of(line)))
	const height = Math.max(...block.typings.map((typing) => typing.lines.length))
	const y = Math.round(block.top * (layout.h - 1))
	const x = block.side === 'left' ? panel.x - GAP - 1 - width : panel.x + panel.w + GAP + 1
	const is_in = x >= 0 && x + width <= layout.w && y + height <= layout.h

	return is_in ? { x, y } : undefined
}

function style_of(block: Block, word: string): string {
	if (block.is_label) return STYLES.label

	return word.startsWith(MARK) ? STYLES.mark : STYLES.text
}

// One line's words, `left` letters of them at most; the letters it used.
function draw_line(
	grid: Grid,
	at: { block: Block; x: number; y: number },
	line: Line,
	left: number,
): number {
	let { x } = at
	let used = 0

	for (const word of line) {
		const text = word.slice(0, Math.max(0, left - used))

		put(grid, { x, y: at.y }, text, style_of(at.block, word))
		used += text.length
		x += word.length + GAP
	}

	return used
}

function draw_block(
	grid: Grid,
	block: Block,
	at: { x: number; y: number },
	shown: { typing: Typing; count: number },
): void {
	let left = shown.count

	for (const [row, line] of shown.typing.lines.entries()) {
		if (left <= 0) return
		left -= draw_line(grid, { block, x: at.x, y: at.y + row }, line, left)
	}
}

// Every block as typed at `ms`, beside the panel's place.
function draw_blocks(grid: Grid, place: { panel: Area; layout: ThemeLayout }, ms: number): void {
	for (const block of BLOCKS) {
		const at = place_of(block, place.panel, place.layout)
		const shown = typed(block, ms)

		if (at && shown && shown.count > 0) draw_block(grid, block, at, shown)
	}
}

const run_board_theme_skynet_blocks = { draw_blocks, letter_moments }

export { run_board_theme_skynet_blocks }
